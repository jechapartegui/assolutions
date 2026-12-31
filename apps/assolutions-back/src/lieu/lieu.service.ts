import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';

import { CreateLieuDto, UpdateLieuDto } from './lieu.dto';
import { LieuEntity } from './lieu.entity';
import { resolveDataEsReference } from './data-es.service';

@Injectable()
export class LieuService {
  constructor(
    @InjectRepository(LieuEntity) private readonly repo: Repository<LieuEntity>,
    
  ) {}

  listForProject(projectId: number) {
    return this.repo.find({ where: { project_id: projectId }, order: { id: 'ASC' } });
  }

  async getForProject(id: number, projectId: number) {
    const item = await this.repo.findOne({ where: { id } });
    if (!item) throw new NotFoundException(`lieu ${id} introuvable`);
    if (item.project_id !== projectId) throw new ForbiddenException('WRONG_PROJECT');
    return item;
  }

  async create(dto: CreateLieuDto, projectId: number) {
    const { data_es_id, ...local } = dto;
    if (data_es_id) await this.ensureReferenceAvailable(data_es_id, projectId);
    const data_es = data_es_id ? await resolveDataEsReference(data_es_id) : null;
    const entity = this.repo.create({ ...local, project_id: projectId, data_es_id: data_es_id ?? null, data_es });
    return this.save(entity);
  }

  async update(id: number, dto: UpdateLieuDto, projectId: number) {
    const item = await this.getForProject(id, projectId);
    const { data_es_id, ...local } = dto;
    // Undefined = legacy client / no change; null = explicit unlink.
    if (data_es_id !== undefined && data_es_id !== item.data_es_id) {
      if (data_es_id) await this.ensureReferenceAvailable(data_es_id, projectId, id);
      item.data_es = data_es_id ? await resolveDataEsReference(data_es_id) : null;
      item.data_es_id = data_es_id;
    }
    Object.assign(item, local, { project_id: projectId, date_maj: new Date() });
    return this.save(item);
  }

  async refreshReference(id: number, projectId: number) {
    const item = await this.getForProject(id, projectId);
    if (!item.data_es_id) throw new BadRequestException('DATA_ES_ID_REQUIRED');
    const data_es = await resolveDataEsReference(item.data_es_id, true);
    // Refresh only the snapshot, never the club name/address or course/session IDs.
    const result = await this.repo.update({ id, project_id: projectId, data_es_id: item.data_es_id }, { data_es, date_maj: new Date() });
    if (!result.affected) throw new ConflictException('DATA_ES_REFERENCE_CHANGED');
    return this.getForProject(id, projectId);
  }

  private async ensureReferenceAvailable(reference: string, projectId: number, exceptId?: number) {
    const existing = await this.repo.findOne({ where: { project_id: projectId, data_es_id: reference } });
    if (existing && existing.id !== exceptId) this.referenceConflict();
  }

  private referenceConflict(): never {
    throw new ConflictException({ code: 'DATA_ES_DUPLICATE', message: 'Cet équipement Data ES est déjà rattaché à un lieu de ce projet.' });
  }

  private async save(item: LieuEntity) {
    try { return await this.repo.save(item); }
    catch (error: unknown) {
      const driver = (error as { driverError?: { code?: string; constraint?: string } })?.driverError;
      if (driver?.code === '23505' && driver.constraint === 'uq_lieu_project_data_es_id') this.referenceConflict();
      throw error;
    }
  }

  async remove(id: number, projectId: number) {
    const item = await this.getForProject(id, projectId);
    await this.repo.remove(item);
    return { ok: true };
  }

  async search(query: string, projectId: number) {
    return this.repo.find({
      where: {
        project_id: projectId,
        nom: ILike(`%${query}%`),
      },
      order: { id: 'ASC' },
    });
  }
}
