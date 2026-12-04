import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { ContratProfEntity } from '../contrat_prof/contrat_prof.entity';
import { DocumentEntity } from '../document/document.entity';
import { FluxFinancierEntity } from '../flux_financier/flux_financier.entity';
import { ClasseComptableEntity } from '../finance/classe_comptable.entity';
import { ProfesseurEntity } from '../professeur/professeur.entity';
import { PersonneEntity } from '../personne/personne.entity';
import { CompteEntity } from '../compte/compte.entity';
import { ProjectEntity } from '../project/project.entity';
import { MessageService } from '../message/message.service';
import { SaisonEntity } from '../saison/saison.entity';
import { SeanceProfesseurEntity } from '../seance_professeur/seance_professeur.entity';
import { SeanceEntity } from '../seance/seance.entity';
import { AddCraLigneDto, AddCraSeanceDto, FinalizeFactureDto, OpenCraDto, ReturnCraDto, UpdateCraLigneDto } from './cra.dto';
import { CraEntity, CraLigneEntity, FactureProfEntity } from './cra.entity';

@Injectable()
export class CraService {
  constructor(
    @InjectRepository(CraEntity) private readonly craRepo: Repository<CraEntity>,
    @InjectRepository(CraLigneEntity) private readonly ligneRepo: Repository<CraLigneEntity>,
    @InjectRepository(FactureProfEntity) private readonly factureRepo: Repository<FactureProfEntity>,
    @InjectRepository(ContratProfEntity) private readonly contratRepo: Repository<ContratProfEntity>,
    @InjectRepository(ProfesseurEntity) private readonly profRepo: Repository<ProfesseurEntity>,
    @InjectRepository(PersonneEntity) private readonly personneRepo: Repository<PersonneEntity>,
    @InjectRepository(CompteEntity) private readonly compteRepo: Repository<CompteEntity>,
    @InjectRepository(ProjectEntity) private readonly projectRepo: Repository<ProjectEntity>,
    @InjectRepository(SaisonEntity) private readonly saisonRepo: Repository<SaisonEntity>,
    @InjectRepository(SeanceProfesseurEntity) private readonly spRepo: Repository<SeanceProfesseurEntity>,
    @InjectRepository(SeanceEntity) private readonly seanceRepo: Repository<SeanceEntity>,
    @InjectRepository(DocumentEntity) private readonly documentRepo: Repository<DocumentEntity>,
    private readonly dataSource: DataSource,
    private readonly messageService: MessageService,
  ) {}

  private async contratForProject(id: number, projectId: number) {
    const contrat = await this.contratRepo.findOne({ where: { id } });
    if (!contrat) throw new NotFoundException('CONTRAT_PROF_NOT_FOUND');
    const saison = await this.saisonRepo.findOne({ where: { id: contrat.saison_id } });
    if (!saison || saison.project_id !== projectId) throw new ForbiddenException('WRONG_PROJECT');
    return { contrat, saison };
  }

  async getProfessorContext(userId: number, projectId: number) {
    const personnes = await this.personneRepo.find({ where: { compte: userId, archive: false } });
    const personIds = personnes.map((p) => p.id);
    if (!personIds.length) throw new ForbiddenException('PROFESSOR_PROFILE_NOT_FOUND');

    const profs = await this.profRepo.find({ where: { id: In(personIds), project_id: projectId } });
    const profIds = profs.map((p) => p.id);
    if (!profIds.length) throw new ForbiddenException('PROFESSOR_PROFILE_NOT_FOUND');

    const saison = await this.saisonRepo.findOne({ where: { project_id: projectId, active: true } });
    if (!saison) throw new NotFoundException('ACTIVE_SEASON_NOT_FOUND');

    const contrats = await this.contratRepo.find({
      where: { saison_id: saison.id, professeur_id: In(profIds) },
      order: { date_debut: 'ASC', id: 'ASC' },
    });
    if (!contrats.length) throw new NotFoundException('PROFESSOR_CONTRACT_NOT_FOUND');

    const today = new Date();
    const todayIso = this.localIsoDate(today);
    const available = new Map<string, { annee: number; mois: number; contrat_prof_id: number }>();

    for (const contrat of contrats) {
      const start = contrat.date_debut > saison.date_debut ? contrat.date_debut : saison.date_debut;
      const contractualEnd = contrat.date_fin && contrat.date_fin < saison.date_fin ? contrat.date_fin : saison.date_fin;
      const end = contractualEnd < todayIso ? contractualEnd : todayIso;
      if (start > end) continue;

      const cursor = new Date(Number(start.slice(0, 4)), Number(start.slice(5, 7)) - 1, 1);
      const last = new Date(Number(end.slice(0, 4)), Number(end.slice(5, 7)) - 1, 1);
      while (cursor <= last) {
        const annee = cursor.getFullYear();
        const mois = cursor.getMonth() + 1;
        const key = `${annee}-${String(mois).padStart(2, '0')}`;
        if (available.has(key)) throw new BadRequestException('MULTIPLE_PROFESSOR_CONTRACTS_FOR_MONTH');
        available.set(key, { annee, mois, contrat_prof_id: contrat.id });
        cursor.setMonth(cursor.getMonth() + 1);
      }
    }

    const months = Array.from(available.values()).sort((a, b) => b.annee - a.annee || b.mois - a.mois);
    const existing = months.length
      ? await this.craRepo.find({ where: { contrat_prof_id: In(contrats.map((x) => x.id)) } })
      : [];

    return {
      saison: { id: saison.id, nom: saison.nom, date_debut: saison.date_debut, date_fin: saison.date_fin },
      professeur_ids: profIds,
      months: months.map((m) => {
        const cra = existing.find((x) => x.contrat_prof_id === m.contrat_prof_id && x.annee === m.annee && x.mois === m.mois);
        return { annee: m.annee, mois: m.mois, statut: cra?.statut ?? 'A_SAISIR', cra_id: cra?.id ?? null };
      }),
    };
  }

  async openMine(userId: number, projectId: number, annee: number, mois: number) {
    if (!Number.isInteger(annee) || !Number.isInteger(mois) || mois < 1 || mois > 12) {
      throw new BadRequestException('INVALID_CRA_PERIOD');
    }
    const context = await this.getProfessorContext(userId, projectId);
    const allowed = context.months.find((x) => x.annee === annee && x.mois === mois);
    if (!allowed) throw new BadRequestException('CRA_PERIOD_NOT_AVAILABLE');

    const personnes = await this.personneRepo.find({ where: { compte: userId, archive: false } });
    const profIds = (await this.profRepo.find({
      where: { id: In(personnes.map((p) => p.id)), project_id: projectId },
    })).map((p) => p.id);
    const saison = await this.saisonRepo.findOne({ where: { project_id: projectId, active: true } });
    if (!saison) throw new NotFoundException('ACTIVE_SEASON_NOT_FOUND');
    const contrats = await this.contratRepo.find({ where: { saison_id: saison.id, professeur_id: In(profIds) } });
    const monthStart = `${annee}-${String(mois).padStart(2, '0')}-01`;
    const monthEndDate = new Date(annee, mois, 0);
    const monthEnd = this.localIsoDate(monthEndDate);
    const matches = contrats.filter((x) => x.date_debut <= monthEnd && (!x.date_fin || x.date_fin >= monthStart));
    if (matches.length !== 1) throw new BadRequestException('PROFESSOR_CONTRACT_NOT_UNIQUE_FOR_PERIOD');

    return this.open({ contrat_prof_id: matches[0].id, annee, mois }, projectId);
  }

  private async assertCraOwner(cra: CraEntity, projectId: number, userId: number) {
    if (cra.project_id !== projectId) throw new ForbiddenException('WRONG_PROJECT');
    const contrat = await this.contratRepo.findOne({ where: { id: cra.contrat_prof_id } });
    if (!contrat) throw new NotFoundException('CONTRAT_PROF_NOT_FOUND');
    const personne = await this.personneRepo.findOne({ where: { id: contrat.professeur_id, compte: userId, archive: false } });
    const prof = await this.profRepo.findOne({ where: { id: contrat.professeur_id, project_id: projectId } });
    if (!personne || !prof) throw new ForbiddenException('CRA_NOT_OWNED_BY_USER');
  }

  private localIsoDate(value: Date): string {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private invoicePeriodDate(cra: Pick<CraEntity, 'annee' | 'mois'>): string {
    return this.localIsoDate(new Date(cra.annee, cra.mois, 1));
  }

  async open(dto: OpenCraDto, projectId: number) {
    const { contrat, saison } = await this.contratForProject(dto.contrat_prof_id, projectId);
    let cra = await this.craRepo.findOne({ where: { contrat_prof_id: contrat.id, annee: dto.annee, mois: dto.mois } });
    if (cra) return this.get(cra.id, projectId);

    cra = await this.craRepo.save(this.craRepo.create({
      project_id: projectId, saison_id: saison.id, contrat_prof_id: contrat.id,
      annee: dto.annee, mois: dto.mois, statut: 'BROUILLON', montant_total: '0',
    }));

    const debut = `${dto.annee}-${String(dto.mois).padStart(2, '0')}-01`;
    const finDate = new Date(dto.annee, dto.mois, 0);
    const fin = `${dto.annee}-${String(dto.mois).padStart(2, '0')}-${String(finDate.getDate()).padStart(2, '0')}`;
    const prof = await this.profRepo.findOne({ where: { id: contrat.professeur_id } });
    const defaultRate = Number(prof?.hourly_rate ?? 0);

    const rows = await this.spRepo.createQueryBuilder('sp')
      .innerJoin('seance', 's', 's.seance_id = sp.seance_id')
      .where('sp.professeurcontract_id = :contratId', { contratId: contrat.id })
      .andWhere('s.date_seance BETWEEN :debut AND :fin', { debut, fin })
      .select(['sp.id AS id', 'sp.minutes AS minutes', 'sp.cout AS cout', 's.date_seance AS date', 's.label AS label'])
      .orderBy('s.date_seance', 'ASC').getRawMany();

    if (rows.length) {
      await this.ligneRepo.save(rows.map((r: any) => {
        const qty = Number(r.minutes) / 60;
        const rate = r.cout != null && Number(r.cout) > 0 ? Number(r.cout) / Math.max(qty, 0.01) : defaultRate;
        return this.ligneRepo.create({
          cra_id: cra!.id, seance_professeur_id: Number(r.id), date: r.date, type: 'SEANCE',
          libelle: r.label || 'Séance', quantite: qty.toFixed(2), taux: rate.toFixed(2),
          montant: (qty * rate).toFixed(2),
        });
      }));
    }
    await this.recalculate(cra.id);
    return this.get(cra.id, projectId);
  }

  async get(id: number, projectId: number, userId?: number) {
    const cra = await this.craRepo.findOne({ where: { id } });
    if (!cra) throw new NotFoundException('CRA_NOT_FOUND');
    if (userId != null) await this.assertCraOwner(cra, projectId, userId);
    else if (cra.project_id !== projectId) throw new ForbiddenException('WRONG_PROJECT');
    const lignes = await this.ligneRepo.find({ where: { cra_id: id }, order: { date: 'ASC', id: 'ASC' } });
    const facture = await this.factureRepo.findOne({ where: { cra_id: id } });
    return { ...cra, lignes, facture, date_facturation_prevue: this.invoicePeriodDate(cra) };
  }

  // Le professeur et le club verrouillent la même ligne CRA. Une page ouverte
  // avant une modification doit être rechargée avant d'écraser les corrections.
  private async editProfessorDraft(id:number,projectId:number,userId:number,version:string|undefined,edit:(cra:CraEntity,manager:EntityManager)=>Promise<void>,submit=false) {
    return this.dataSource.transaction(async manager=>{
      const cra=await this.lockedCra(manager,id,projectId,'BROUILLON');
      await this.assertCraOwner(cra,projectId,userId);
      if(version && new Date(version).getTime()!==new Date(cra.updated_at).getTime())throw new BadRequestException('CRA_CHANGED_RELOAD');
      await edit(cra,manager);
      const lines=await manager.getRepository(CraLigneEntity).find({where:{cra_id:id}});
      const cents=lines.reduce((sum,line)=>sum+Math.round(Number(line.montant)*100),0);
      if(!Number.isSafeInteger(cents)||Math.abs(cents)>999999999999)throw new BadRequestException('INVALID_CRA_TOTAL');
      cra.montant_total=(cents/100).toFixed(2);
      if(submit){cra.statut='SOUMIS';cra.date_validation=new Date();}
      cra.updated_at=new Date(Math.max(Date.now(),new Date(cra.updated_at).getTime()+1));
      return manager.save(CraEntity,cra);
    });
  }

  async addLine(id:number,dto:AddCraLigneDto,projectId:number,userId:number) {
    await this.editProfessorDraft(id,projectId,userId,dto.version,async(cra,manager)=>{
      await this.insertManualLine(cra,dto,manager.getRepository(CraLigneEntity));
    });
    return this.get(id,projectId,userId);
  }

  async updateLine(id:number,lineId:number,dto:UpdateCraLigneDto,projectId:number,userId:number) {
    await this.editProfessorDraft(id,projectId,userId,dto.version,async(cra,manager)=>{
      const repo=manager.getRepository(CraLigneEntity);
      const line=await repo.findOne({where:{id:lineId,cra_id:cra.id}});
      if(!line)throw new NotFoundException('CRA_LINE_NOT_FOUND');
      this.applyLineAmount(line,dto);
      await repo.save(line);
    });
    return this.get(id,projectId,userId);
  }

  async availableSessions(id: number, projectId: number, userId: number) {
    const cra = await this.craRepo.findOne({ where: { id } });
    if (!cra || cra.project_id !== projectId) throw new NotFoundException('CRA_NOT_FOUND');
    await this.assertCraOwner(cra, projectId, userId);
    return this.sessionsForCra(cra);
  }

  async adminAvailableSessions(id: number, projectId: number) {
    const cra = await this.craRepo.findOne({ where: { id, project_id: projectId } });
    if (!cra) throw new NotFoundException('CRA_NOT_FOUND');
    if (!['SOUMIS','BROUILLON'].includes(cra.statut)) throw new BadRequestException('CRA_LOCKED');
    return this.sessionsForCra(cra);
  }

  private async sessionsForCra(cra: CraEntity) {
    const start = `${cra.annee}-${String(cra.mois).padStart(2,'0')}-01`;
    const end = this.localIsoDate(new Date(cra.annee, cra.mois, 0));
    const used = (await this.ligneRepo.find({ where: { cra_id: cra.id } }))
      .map(x => x.seance_professeur_id).filter((x): x is number => x != null);
    const linked = used.length ? await this.spRepo.find({ where: { id: In(used) } }) : [];
    const usedSessions = new Set(linked.map(x => x.seance_id));
    const sessions = await this.seanceRepo.createQueryBuilder('s')
      .where('s.saison_id = :saisonId', { saisonId: cra.saison_id })
      .andWhere('s.date_seance BETWEEN :start AND :end', { start, end })
      .orderBy('s.date_seance','ASC').addOrderBy('s.heure_debut','ASC').getMany();
    return sessions.map(s => ({
      seance_id: s.seance_id, date: s.date_seance, heure_debut: s.heure_debut,
      duree_seance: s.duree_seance, label: s.label || 'Séance',
      alreadyLinked: usedSessions.has(s.seance_id),
    }));
  }

  async addSession(id:number,dto:AddCraSeanceDto,projectId:number,userId:number) {
    await this.editProfessorDraft(id,projectId,userId,dto.version,async(cra,manager)=>{
      await this.insertSessionLine(cra,dto,manager);
    });
    return this.get(id,projectId,userId);
  }

  async removeLine(id:number,lineId:number,projectId:number,userId:number,version?:string) {
    await this.editProfessorDraft(id,projectId,userId,version,async(cra,manager)=>{
      const repo=manager.getRepository(CraLigneEntity);
      const line=await repo.findOne({where:{id:lineId,cra_id:cra.id}});
      if(!line)throw new NotFoundException('CRA_LINE_NOT_FOUND');
      await repo.remove(line);
    });
    return this.get(id,projectId,userId);
  }

  async validate(id:number,projectId:number,userId:number,version?:string) {
    const cra=await this.editProfessorDraft(id,projectId,userId,version,async()=>{},true);
    const project = await this.projectRepo.findOne({ where: { id: projectId } });
    const contrat = await this.contratRepo.findOne({ where: { id: cra.contrat_prof_id } });
    const personne = contrat ? await this.personneRepo.findOne({ where: { id: contrat.professeur_id } }) : null;
    const professorName = personne ? `${personne.first_name} ${personne.last_name}`.trim() : 'Un professeur';
    if (project?.login) {
      await this.messageService.sendAutomaticMail({
        to: project.login, projectId, record: `CRA_SOUMIS_${cra.id}`,
        subject: `CRA à valider - ${professorName} - ${String(cra.mois).padStart(2,'0')}/${cra.annee}`,
        html: `<p>Bonjour,</p><p><strong>${professorName}</strong> vient de soumettre son CRA pour <strong>${String(cra.mois).padStart(2,'0')}/${cra.annee}</strong>.</p><p>Montant déclaré : <strong>${Number(cra.montant_total).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})} €</strong>.</p><p>Le CRA est maintenant en attente de contrôle. Vous pouvez consulter le détail, le valider ou le renvoyer au professeur avec un commentaire depuis <strong>Administration → CRA professeurs</strong>.</p><p>Assolutions</p>`,
      });
    }
    return this.get(id, projectId, userId);
  }

  async listAdmin(projectId: number) {
    const saison = await this.saisonRepo.findOne({ where: { project_id: projectId, active: true } });
    if (!saison) return [];
    const cras = await this.craRepo.find({ where: { project_id: projectId, saison_id: saison.id }, order: { annee: 'DESC', mois: 'DESC', id: 'DESC' } });
    const result:any[] = [];
    for (const cra of cras) {
      const contrat = await this.contratRepo.findOne({ where: { id: cra.contrat_prof_id } });
      const personne = contrat ? await this.personneRepo.findOne({ where: { id: contrat.professeur_id } }) : null;
      result.push({ ...cra, professeur: personne ? `${personne.first_name} ${personne.last_name}`.trim() : `Professeur #${contrat?.professeur_id ?? '?'}` });
    }
    return result;
  }

  async getAdmin(id:number, projectId:number) {
    const cra=await this.craRepo.findOne({where:{id,project_id:projectId}});
    if(!cra) throw new NotFoundException('CRA_NOT_FOUND');
    const lignes=await this.ligneRepo.find({where:{cra_id:id},order:{date:'ASC',id:'ASC'}});
    const contrat = await this.contratRepo.findOne({where:{id:cra.contrat_prof_id}});
    const professeur = contrat ? await this.profRepo.findOne({where:{id:contrat.professeur_id,project_id:projectId}}) : null;
    const facture = await this.factureRepo.findOne({where:{cra_id:id}});
    const flux = cra.statut === 'FACTURE' && !facture ? await this.dataSource.getRepository(FluxFinancierEntity).findOne({where:{project_id:projectId,origine:'CRA',info:`CRA #${id} - sans facture`}}) : null;
    return {...cra,lignes,facture,date_facturation_prevue:this.invoicePeriodDate(cra),date_facturation:facture?.date_facture ?? flux?.date ?? null,taux_horaire:Number(professeur?.hourly_rate ?? 0)};
  }

  private async lockedCra(manager: EntityManager, id: number, projectId: number, expectedStatus: 'BROUILLON'|'SOUMIS'): Promise<CraEntity> {
    const cra = await manager.findOne(CraEntity, { where: { id, project_id: projectId }, lock: { mode: 'pessimistic_write' } });
    if (!cra) throw new NotFoundException('CRA_NOT_FOUND');
    if (cra.statut !== expectedStatus) throw new BadRequestException('CRA_CHANGED_RELOAD');
    return cra;
  }

  private assertLineAmount(quantite: number, taux: number): void {
    if (!Number.isFinite(quantite) || !Number.isFinite(taux) || quantite < 0.01 || taux < 0 ||
        quantite > 99999999.99 || taux > 99999999.99 || quantite * taux > 9999999999.99)
      throw new BadRequestException('INVALID_CRA_LINE_AMOUNT');
  }

  private applyLineAmount(line: CraLigneEntity, dto: UpdateCraLigneDto): void {
    this.assertLineAmount(dto.quantite, dto.taux);
    line.quantite = dto.quantite.toFixed(2);
    line.taux = dto.taux.toFixed(2);
    const sign = line.type === 'REDUCTION' ? -1 : 1;
    line.montant = (sign * Number(line.quantite) * Number(line.taux)).toFixed(2);
  }

  private assertManualLine(cra: CraEntity, dto: AddCraLigneDto): void {
    const periodStart = `${cra.annee}-${String(cra.mois).padStart(2, '0')}-01`;
    const periodEnd = this.localIsoDate(new Date(cra.annee, cra.mois, 0));
    const today = this.localIsoDate(new Date());
    const maxDate = periodEnd < today ? periodEnd : today;
    if (dto.date < periodStart || dto.date > maxDate) throw new BadRequestException('CRA_LINE_DATE_OUTSIDE_PERIOD');
    if (!['PRESTATION', 'FRAIS', 'REDUCTION'].includes(dto.type)) throw new BadRequestException('INVALID_CRA_LINE_TYPE');
    this.assertLineAmount(dto.quantite, dto.taux);
    if (!dto.libelle.trim() || dto.libelle.length > 255 || !/^\d{4}-\d{2}-\d{2}$/.test(dto.date)) throw new BadRequestException('INVALID_CRA_LINE');
  }

  private async insertManualLine(cra: CraEntity, dto: AddCraLigneDto, repo: Repository<CraLigneEntity>): Promise<void> {
    this.assertManualLine(cra,dto);
    const sign = dto.type === 'REDUCTION' ? -1 : 1;
    const montant = sign * Number(dto.quantite.toFixed(2)) * Number(dto.taux.toFixed(2));
    await repo.save(repo.create({
      cra_id: cra.id, seance_professeur_id: null, date: dto.date, type: dto.type,
      libelle: dto.libelle.trim(), quantite: dto.quantite.toFixed(2), taux: dto.taux.toFixed(2), montant: montant.toFixed(2),
    }));
  }

  private async insertSessionLine(cra: CraEntity, dto: AddCraSeanceDto, manager: EntityManager): Promise<void> {
    const repo = manager.getRepository(CraLigneEntity);
    this.assertLineAmount(dto.quantite, dto.taux);
    if (dto.quantite * 60 > 2147483647) throw new BadRequestException('INVALID_CRA_LINE_AMOUNT');
    const seance = await manager.getRepository(SeanceEntity).findOne({ where: { seance_id: dto.seance_id, saison_id: cra.saison_id } });
    if (!seance) throw new NotFoundException('SEANCE_NOT_FOUND');
    if (Number(seance.date_seance.slice(0,4)) !== cra.annee || Number(seance.date_seance.slice(5,7)) !== cra.mois)
      throw new BadRequestException('SEANCE_OUTSIDE_CRA_PERIOD');
    const existingSp = await manager.getRepository(SeanceProfesseurEntity).findOne({ where: { seance_id: seance.seance_id, professeurcontract_id: cra.contrat_prof_id } });
    let sp = existingSp;
    if (!sp) {
      sp = await manager.getRepository(SeanceProfesseurEntity).save(manager.getRepository(SeanceProfesseurEntity).create({
        seance_id: seance.seance_id, professeurcontract_id: cra.contrat_prof_id,
        minutes: Math.round(dto.quantite * 60), cout: (dto.quantite * dto.taux).toFixed(2), info: 'Ajouté depuis le CRA', statut: 'prévue',
      }));
    }
    if (await repo.findOne({ where: { cra_id: cra.id, seance_professeur_id: sp.id } }))
      throw new BadRequestException('SEANCE_ALREADY_IN_CRA');
    await repo.save(repo.create({
      cra_id: cra.id,seance_professeur_id:sp.id,date:seance.date_seance,type:'SEANCE',
      libelle:seance.label||'Séance',quantite:dto.quantite.toFixed(2),taux:dto.taux.toFixed(2),
      montant:(Number(dto.quantite.toFixed(2))*Number(dto.taux.toFixed(2))).toFixed(2),
    }));
  }

  async clubValidate(id: number, projectId: number, dto: ReturnCraDto) {
    return this.reviewCra(id, projectId, dto, 'VALIDE_CLUB','SOUMIS');
  }

  async clubReturn(id: number, projectId: number, dto: ReturnCraDto) {
    return this.reviewCra(id, projectId, dto, 'BROUILLON','SOUMIS');
  }

  async clubSaveDraft(id:number,projectId:number,dto:ReturnCraDto) {
    return this.reviewCra(id,projectId,dto,'BROUILLON','BROUILLON');
  }

  /** Le brouillon et les décisions du club partagent les mêmes règles et la transaction. */
  private async reviewCra(id: number, projectId: number, dto: ReturnCraDto, target: 'VALIDE_CLUB' | 'BROUILLON', expectedStatus:'BROUILLON'|'SOUMIS') {
    const modifications = dto.modifications ?? [];
    const suppressions = dto.suppressions ?? [];
    const ajouts = dto.ajouts ?? [];
    const seances = dto.seances ?? [];
    const changed = modifications.length + suppressions.length + ajouts.length + seances.length > 0;
    const cra = await this.dataSource.transaction(async manager => {
      const current = await this.lockedCra(manager, id, projectId,expectedStatus);
      if (((changed || expectedStatus==='BROUILLON') && !dto.version) || (dto.version && new Date(dto.version).getTime() !== new Date(current.updated_at).getTime())) {
        throw new BadRequestException('CRA_CHANGED_RELOAD');
      }
      const repo = manager.getRepository(CraLigneEntity);
      const lines = await repo.find({ where: { cra_id: id } });
      const byId = new Map(lines.map(line => [line.id, line]));
      const touched = new Set<number>();
      for (const change of modifications) {
        const line = byId.get(change.id);
        if (!line || touched.has(change.id)) throw new BadRequestException('INVALID_CRA_LINE_SELECTION');
        touched.add(change.id);
        if (change.date != null || change.type != null || change.libelle != null) {
          if (line.seance_professeur_id != null || line.type === 'SEANCE') throw new BadRequestException('CRA_SESSION_METADATA_LOCKED');
          const metadata = {date:change.date ?? line.date,type:change.type ?? line.type,libelle:change.libelle ?? line.libelle,quantite:change.quantite,taux:change.taux};
          this.assertManualLine(current,metadata);
          line.date = metadata.date;
          line.type = metadata.type;
          line.libelle = metadata.libelle.trim();
        }
        this.applyLineAmount(line, change);
        await repo.save(line);
      }
      for (const lineId of suppressions) {
        const line = byId.get(lineId);
        if (!line || touched.has(lineId)) throw new BadRequestException('INVALID_CRA_LINE_SELECTION');
        touched.add(lineId);
        await repo.remove(line);
      }
      for (const line of ajouts) await this.insertManualLine(current, line, repo);
      for (const session of seances) await this.insertSessionLine(current, session, manager);
      const saved = await repo.find({ where: { cra_id: id } });
      const total = saved.reduce((sum, line) => sum + Math.round(Number(line.montant)*100), 0);
      if (!Number.isSafeInteger(total) || Math.abs(total)>999999999999) throw new BadRequestException('INVALID_CRA_TOTAL');
      current.montant_total = (total/100).toFixed(2);
      current.statut = target;
      const defaultComment = changed && expectedStatus==='SOUMIS' ? (target === 'BROUILLON'
        ? 'Le club a corrigé les lignes du CRA. Vérifiez-les avant de le soumettre à nouveau.'
        : 'Le club a corrigé les lignes du CRA avant validation. Consultez le détail avant de préparer votre facture.') : null;
      current.commentaire_club = [dto.commentaire?.trim(),defaultComment].filter(Boolean).join('\n\n').slice(0,4000) || null;
      if (target === 'BROUILLON') current.date_validation = null;
      current.updated_at = new Date(Math.max(Date.now(),new Date(current.updated_at).getTime()+1));
      return manager.save(CraEntity, current);
    });
    if(expectedStatus==='BROUILLON')return this.getAdmin(id,projectId);
    const validated = target === 'VALIDE_CLUB';
    const period = String(cra.mois).padStart(2,'0') + '/' + cra.annee;
    const total = Number(cra.montant_total).toLocaleString('fr-FR',{style:'currency',currency:'EUR'});
    const message = changed ? 'Le club a corrigé les lignes de votre CRA. ' : '';
    const action = validated ? 'Consultez le détail validé puis déposez votre facture depuis Assolutions.' : 'Consultez le détail et le commentaire du club puis soumettez votre CRA à nouveau.';
    let notification_envoyee = false;
    try {
      notification_envoyee = await this.mailProfessor(cra,validated?'CRA validé par le club':'CRA à vérifier et soumettre à nouveau',
        '<p>Votre CRA de <strong>'+period+'</strong> a été '+(validated?'validé':'renvoyé')+' par le club.</p><p>'+message+'Montant : <strong>'+total+'</strong>.</p><p>'+action+'</p>');
    } catch (error) {
      console.error('Notification de contrôle CRA échouée', cra.id, error instanceof Error ? error.message : String(error));
    }
    return { ...(await this.getAdmin(id,projectId)), notification_envoyee };
  }

  private async mailProfessor(cra:CraEntity,subject:string,html:string) {
    const contrat=await this.contratRepo.findOne({where:{id:cra.contrat_prof_id}});
    if(!contrat)return false;
    const personne=await this.personneRepo.findOne({where:{id:contrat.professeur_id}});
    if(!personne)return false;
    const compte=await this.compteRepo.findOne({where:{id:personne.compte}});
    if(!compte?.login)return false;
    await this.messageService.sendAutomaticMail({to:compte.login,name:`${personne.first_name} ${personne.last_name}`,projectId:cra.project_id,record:`CRA_CLUB_${cra.id}_${cra.statut}`,subject,html});
    return true;
  }

  private async craExpenseClassId(
    manager: any,
    projectId: number,
    contrat: ContratProfEntity,
  ): Promise<number> {
    // Contract classification: CDI / CDD are employee salaries (641).
    // Every other contract value (including unspecified values) is an
    // external service (604), per the association's accounting convention.
    const contractType = String(contrat.type_contrat ?? '').trim();
    const isEmploymentContract = /(^|[^a-z0-9])(CDI|CDD)([^a-z0-9]|$)/i.test(contractType);
    const code: '604' | '641' = isEmploymentContract ? '641' : '604';

    const classe = await manager
      .getRepository(ClasseComptableEntity)
      .createQueryBuilder('classe')
      .where('classe.code = :code', { code })
      .andWhere('classe.actif = true')
      .andWhere('classe.recette = false')
      .andWhere('classe.lang = :lang', { lang: 'fr' })
      .andWhere('(classe.pays IS NULL OR UPPER(classe.pays) = :pays)', { pays: 'FR' })
      .andWhere('(classe.project_id IS NULL OR classe.project_id = :projectId)', { projectId })
      .orderBy('CASE WHEN classe.project_id = :projectId THEN 0 ELSE 1 END', 'ASC')
      .addOrderBy('classe.id', 'ASC')
      .getOne();

    if (!classe) {
      throw new BadRequestException('CLASSE_COMPTABLE_' + code + '_ABSENTE');
    }
    return classe.id;
  }

  // Common lock for professor and admin, with or without a document.
  // Never create a second expense if the CRA has already been processed.
  private async lockForBilling(manager:EntityManager,id:number,projectId:number,userId?:number) {
    const cra=await manager.findOne(CraEntity,{where:{id,project_id:projectId},lock:{mode:'pessimistic_write'}});
    if(!cra)throw new NotFoundException('CRA_NOT_FOUND');
    if(userId!=null)await this.assertCraOwner(cra,projectId,userId);
    if(cra.statut!=='VALIDE_CLUB')throw new BadRequestException('CRA_MUST_BE_VALIDATED_BY_CLUB');
    if(await manager.getRepository(FactureProfEntity).findOne({where:{cra_id:id}}))throw new BadRequestException('INVOICE_ALREADY_EXISTS');
    const existingFlux=await manager.getRepository(FluxFinancierEntity).findOne({where:[
      {project_id:projectId,origine:'CRA',info:`CRA #${id}`},
      {project_id:projectId,origine:'CRA',info:`CRA #${id} - sans facture`},
    ]});
    if(existingFlux)throw new BadRequestException('CRA_FINANCIAL_FLOW_ALREADY_EXISTS');
    const amount=Number(cra.montant_total);
    if(!Number.isFinite(amount)||amount<0)throw new BadRequestException('INVALID_CRA_TOTAL');
    return cra;
  }

  async finalizeWithoutInvoice(id: number, projectId: number, userId: number) {
    return this.billWithoutDocument(id,projectId,userId);
  }

  async adminBill(id:number,projectId:number) {
    await this.billWithoutDocument(id,projectId);
    return this.getAdmin(id,projectId);
  }

  private async billWithoutDocument(id:number,projectId:number,userId?:number) {
    return this.dataSource.transaction(async manager=>{
      const cra=await this.lockForBilling(manager,id,projectId,userId);
      const {contrat,saison}=await this.contratForProject(cra.contrat_prof_id,projectId);
      const personne=await this.personneRepo.findOne({where:{id:contrat.professeur_id}});
      const amount=Number(cra.montant_total);
      const craClassId=await this.craExpenseClassId(manager,projectId,contrat);
      const flux=await manager.getRepository(FluxFinancierEntity).save(manager.getRepository(FluxFinancierEntity).create({
        libelle:`Rémunération ${personne ? `${personne.first_name} ${personne.last_name}`.trim() : `Professeur #${contrat.professeur_id}`} - ${String(cra.mois).padStart(2,'0')}/${cra.annee}`,
        date:this.invoicePeriodDate(cra),destinataire:personne ? `${personne.first_name} ${personne.last_name}`.trim() : `Professeur #${contrat.professeur_id}`,
        recette:false,statut:0,montant:amount,info:`CRA #${cra.id} - sans facture`,project_id:projectId,saison_id:saison.id,
        classe_comptable_id:craClassId,nb_paiement:1,type_frais:'REMUNERATION_PROF',personne_id:contrat.professeur_id,contrat_prof_id:contrat.id,flux_systeme:true,origine:'CRA',
      }));
      cra.statut='FACTURE';cra.updated_at=new Date();await manager.getRepository(CraEntity).save(cra);
      return {cra,flux,sans_facture:true};
    });
  }

  async finalizeInvoice(id: number, dto: FinalizeFactureDto, projectId: number, userId: number) {
    return this.dataSource.transaction(async (manager) => {
      const cra=await this.lockForBilling(manager,id,projectId,userId);
      const document=await manager.getRepository(DocumentEntity).findOne({where:{id:dto.document_id},lock:{mode:'pessimistic_write'}});
      if(!document || (document.project_id != null && document.project_id!==projectId))throw new NotFoundException('DOCUMENT_NOT_FOUND');
      const {contrat,saison}=await this.contratForProject(cra.contrat_prof_id,projectId);
      const amount=Number(cra.montant_total);
      const craClassId=await this.craExpenseClassId(manager,projectId,contrat);
      const flux=await manager.getRepository(FluxFinancierEntity).save(manager.getRepository(FluxFinancierEntity).create({
        libelle:`Facture professeur ${dto.numero || ''} - ${String(cra.mois).padStart(2,'0')}/${cra.annee}`.trim(),
        date:dto.date_facture,destinataire:`Professeur #${contrat.professeur_id}`,recette:false,
        statut:0,montant:amount,info:`CRA #${cra.id}`,project_id:projectId,saison_id:saison.id,
        classe_comptable_id:craClassId,nb_paiement:1,type_frais:'FACTURE_PROF',personne_id:contrat.professeur_id,
        contrat_prof_id:contrat.id,flux_systeme:true,origine:'CRA',
      }));
      const facture=await manager.getRepository(FactureProfEntity).save(manager.getRepository(FactureProfEntity).create({
        cra_id:cra.id,flux_financier_id:flux.id,document_id:document.id,numero:dto.numero??null,
        date_facture:dto.date_facture,montant_ttc:amount.toFixed(2),statut:'DEPOSEE',
      }));
      document.objet_type='FLUX_FINANCIER';document.objet_id=flux.id;document.typedoc='Facture';
      await manager.getRepository(DocumentEntity).save(document);
      cra.statut='FACTURE';cra.updated_at=new Date();
      await manager.getRepository(CraEntity).save(cra);
      return {cra,facture,flux};
    });
  }

  private async recalculate(id: number) {
    const rows = await this.ligneRepo.find({ where: { cra_id: id } });
    const total = rows.reduce((s, x) => s + Number(x.montant), 0);
    await this.craRepo.update(id, { montant_total: total.toFixed(2), updated_at: new Date() });
  }
}
