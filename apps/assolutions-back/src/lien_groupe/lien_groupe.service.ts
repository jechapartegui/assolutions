import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { CoursEntity } from '../cours/cours.entity';
import { SeanceEntity } from '../seance/seance.entity';
import { GroupesEntity } from '../groupes/groupes.entity';
import { InscriptionSaisonEntity } from '../inscription_saison/inscription_saison.entity';
import { SaisonEntity } from '../saison/saison.entity';
import { CreateLienGroupeDto, UpdateLienGroupeDto, UpdateGroupesForPersonneDto, UpdatePlanningGroupesDto } from './lien_groupe.dto';
import { LienGroupeEntity } from './lien_groupe.entity';

@Injectable()
export class LienGroupeService {
  constructor(
    @InjectRepository(LienGroupeEntity)
    private readonly repo: Repository<LienGroupeEntity>,
    @InjectRepository(GroupesEntity)
    private readonly groupesRepo: Repository<GroupesEntity>,
    @InjectRepository(SaisonEntity)
    private readonly saisonRepo: Repository<SaisonEntity>,
    
  ) {}

  private async assertGroupeInProject(groupeId: number, projectId: number) {
    const groupe = await this.groupesRepo.findOne({ where: { id: groupeId } });
    if (!groupe) throw new NotFoundException(`groupe ${groupeId} introuvable`);

    const saison = await this.saisonRepo.findOne({ where: { id: groupe.saison_id } });
    if (!saison) throw new NotFoundException(`saison ${groupe.saison_id} introuvable`);

    if (saison.project_id !== projectId) throw new ForbiddenException('WRONG_PROJECT');
  }


  async listForProject(projectId: number) {
    return this.repo
      .createQueryBuilder('l')
      .innerJoin('groupes', 'g', 'g.id = l.groupe_id')
      .innerJoin('saison', 's', 's.id = g.saison_id')
      .where('s.project_id = :projectId', { projectId })
      .orderBy('l.id', 'ASC')
      .getMany();
  }

  async listGroupesByCoursId(coursId: number[]) {
    const liens = (await this.repo.find({ where: { object_id: In(coursId), object_type: 'cours' } })).map(l => ({ groupe_id: l.groupe_id, cours_id: l.object_id }));
    return liens.reduce((acc, lien) => {
      acc[lien.cours_id] = acc[lien.cours_id] || [];
      acc[lien.cours_id].push(lien.groupe_id);
      return acc;
    }, {} as Record<number, number[]>);
  }
    async listGroupesBySeanceId(seanceId: number[]) {
    const liens = (await this.repo.find({ where: { object_id: In(seanceId), object_type: 'séance' } })).map(l => ({ groupe_id: l.groupe_id, seance_id: l.object_id }));
    return liens.reduce((acc, lien) => {
      acc[lien.seance_id] = acc[lien.seance_id] || [];
      acc[lien.seance_id].push(lien.groupe_id);
      return acc;
    }, {} as Record<number, number[]>);
  }
  async listGroupesByPersonneId(personneId:number[]){
    const liens = (await this.repo.find({ where: { object_id: In(personneId), object_type: 'rider' } })).map(l => ({ groupe_id: l.groupe_id, personne_id: l.object_id }));
    return liens.reduce((acc, lien) => {
      acc[lien.personne_id] = acc[lien.personne_id] || [];
      acc[lien.personne_id].push(lien.groupe_id);
      return acc;
    }, {} as Record<number, number[]>);
  }

  async getForProject(id: number, projectId: number) {
    const item = await this.repo.findOne({ where: { id } });
    if (!item) throw new NotFoundException(`lien_groupe ${id} introuvable`);
    await this.assertGroupeInProject(item.groupe_id, projectId);
    return item;
  }

  async create(dto: CreateLienGroupeDto, projectId: number) {
    await this.assertGroupeInProject(dto.groupe_id, projectId);

    const entity = this.repo.create(dto as CreateLienGroupeDto);
    const saved = await this.repo.save(entity);

    return saved;
  }

  async update(id: number, dto: UpdateLienGroupeDto, projectId: number) {
    const item = await this.getForProject(id, projectId);

    Object.assign(item, dto, { date_maj: new Date() });
    const saved = await this.repo.save(item);

    return saved;
  }

  async remove(id: number, projectId: number) {
    const item = await this.getForProject(id, projectId);
    await this.repo.remove(item);

    return { ok: true };
  }

  async removeidfromgroupe(objectId: number, groupeId: number, type: string) {
    const item = await this.repo.findOne({ where: { object_id: objectId, groupe_id: groupeId, object_type: type } });
    if (!item) throw new NotFoundException(`lien_groupe introuvable pour object ${objectId} groupe ${groupeId} type ${type}`);
    await this.repo.remove(item);
  }

  /** Replace only this member's links for the selected active season. */
  async updateGroupesForPersonne(projectId: number, dto: UpdateGroupesForPersonneDto) {
    return this.repo.manager.transaction(async manager => {
      const { personneId, saisonId } = dto;
      const saison = await manager.findOne(SaisonEntity, {
        where: { id: saisonId, project_id: projectId, active: true },
        lock: { mode: 'pessimistic_read' },
      });
      if (!saison) throw new ForbiddenException('Saison active introuvable pour ce projet.');
      const inscription = await manager.findOne(InscriptionSaisonEntity, {
        where: { personne_id: personneId, saison_id: saisonId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!inscription) throw new ForbiddenException('Cette personne n’est pas inscrite à cette saison.');

      const groupes = await manager.getRepository(GroupesEntity).find({ where: { saison_id: saisonId } });
      const names = new Map(groupes.map(g => [g.id, g.nom]));
      const desired = new Set(dto.groupeIds);
      const expected = new Set(dto.expectedGroupIds);
      if ([...desired, ...expected].some(id => !names.has(id))) {
        throw new BadRequestException('Groupe hors de la saison sélectionnée.');
      }
      const repo = manager.getRepository(LienGroupeEntity);
      const where = { object_type: 'rider', object_id: personneId, groupe_id: In([...names.keys()]) };
      const existing = names.size ? await repo.find({ where }) : [];
      const current = new Set(existing.map(l => l.groupe_id));
      const same = (a: Set<number>, b: Set<number>) => a.size === b.size && [...a].every(id => b.has(id));
      if (!same(current, desired) && !same(current, expected)) {
        throw new ConflictException('Les groupes ont changé. Actualisez la liste avant de réessayer.');
      }
      const remove = existing.filter(l => !desired.has(l.groupe_id));
      if (remove.length) await repo.remove(remove);
      const add = [...desired].filter(id => !current.has(id));
      if (add.length) await repo.save(add.map(groupe_id => repo.create({ groupe_id, object_id: personneId, object_type: 'rider' })));
      const saved = names.size ? await repo.find({ where }) : [];
      return [...new Map(saved.map(l => [l.groupe_id, { id: l.groupe_id, nom: names.get(l.groupe_id), id_lien: l.id }])).values()];
    });
  }

  /** Standalone group edit; no propagation to linked sessions or calendars. */
  async updatePlanningGroupes(projectId: number, dto: UpdatePlanningGroupesDto) {
    return this.repo.manager.transaction(async manager => {
      const { objectType, objectId, saisonId } = dto;
      if (objectType !== 'cours' && objectType !== 'séance') throw new BadRequestException('Type inconnu.');
      const saison = await manager.findOne(SaisonEntity, {
        where: { id: saisonId, project_id: projectId, active: true },
        lock: { mode: 'pessimistic_read' },
      });
      if (!saison) throw new ForbiddenException('Saison active introuvable pour ce projet.');
      const object = objectType === 'cours'
        ? await manager.findOne(CoursEntity, { where: { id: objectId, project_id: projectId, saison_id: saisonId }, lock: { mode: 'pessimistic_write' } })
        : await manager.findOne(SeanceEntity, { where: { seance_id: objectId, saison_id: saisonId }, lock: { mode: 'pessimistic_write' } });
      if (!object) throw new ForbiddenException('Cours ou séance introuvable pour cette saison.');
      const groupes = await manager.getRepository(GroupesEntity).find({ where: { saison_id: saisonId } });
      const byId = new Map(groupes.map(g => [g.id, g]));
      const desired = new Set(dto.groupeIds);
      const expected = new Set(dto.expectedGroupIds);
      if ([...desired, ...expected].some(id => !byId.has(id))) throw new BadRequestException('Groupe hors de la saison sélectionnée.');
      const repo = manager.getRepository(LienGroupeEntity);
      const where = { object_type: objectType, object_id: objectId, groupe_id: In([...byId.keys()]) };
      const existing = byId.size ? await repo.find({ where }) : [];
      const current = new Set(existing.map(l => l.groupe_id));
      const same = (a: Set<number>, b: Set<number>) => a.size === b.size && [...a].every(id => b.has(id));
      if (!same(current, desired) && !same(current, expected)) {
        throw new ConflictException('Les groupes ont changé. Actualisez la liste avant de réessayer.');
      }
      const remove = existing.filter(l => !desired.has(l.groupe_id));
      if (remove.length) await repo.remove(remove);
      const add = [...desired].filter(id => !current.has(id));
      if (add.length) await repo.save(add.map(groupe_id => repo.create({ groupe_id, object_id: objectId, object_type: objectType })));
      return groupes.filter(g => desired.has(g.id)).map(g => ({ ...g, project_id: projectId }));
    });
  }

  async updateGroupesForSeance(seanceId: number, groupeIds: number[], projectId: number) {
    // on vérifie que tous les groupes appartiennent bien au projet
    for (const groupeId of groupeIds) {
      await this.assertGroupeInProject(groupeId, projectId);
    }
    // on récupère les liens existants pour cette séance
    const existing = await this.repo.find({ where: { object_id: seanceId, object_type: 'séance' } });
    const existingGroupeIds = existing.map(e => e.groupe_id);
    // on calcule les liens à supprimer et à ajouter
    const toDelete = existing.filter(e => !groupeIds.includes(e.groupe_id));
    const toAdd = groupeIds.filter(gid => !existingGroupeIds.includes(gid));
    // on supprime les liens à supprimer
    await this.repo.remove(toDelete);
    // on ajoute les liens à ajouter
    const newLiens = toAdd.map(gid => this.repo.create({ groupe_id: gid, object_id: seanceId, object_type: 'séance' }));
    await this.repo.save(newLiens);
  }

  async updateGroupesForCours(coursId: number, groupeIds: number[]) {

    // on récupère les liens existants pour ce cours
    const existing = await this.repo.find({ where: { object_id: coursId, object_type: 'cours' } });
    const existingGroupeIds = existing.map(e => e.groupe_id);
    // on calcule les liens à supprimer et à ajouter
    const toDelete = existing.filter(e => !groupeIds.includes(e.groupe_id));
    const toAdd = groupeIds.filter(gid => !existingGroupeIds.includes(gid));
    // on supprime les liens à supprimer
    await this.repo.remove(toDelete);
    // on ajoute les liens à ajouter
    const newLiens = toAdd.map(gid => this.repo.create({ groupe_id: gid, object_id: coursId, object_type: 'cours' }));
    await this.repo.save(newLiens);
  }

  async lienGroupeByPersonne(personneId: number, saisonId: number) {
    const liens = await this.repo.find({ where: { object_id: personneId, object_type: 'rider' } });
    const groupeIds = liens.map(l => l.groupe_id);
    if (groupeIds.length === 0) return [];
    const groupes = await this.groupesRepo.findBy({ id: In(groupeIds), saison_id: saisonId });
    let retour: LienGroupeEntity[] = [];
   liens.forEach(lien => {
      const groupe = groupes.find(g => g.id === lien.groupe_id);
      if (!groupe) return; // le groupe n'est pas dans la saison demandée
      retour.push(lien);
    });
    return retour;
  }
  }
