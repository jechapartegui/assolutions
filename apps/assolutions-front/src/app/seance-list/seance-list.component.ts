import { estJourneeEntiere } from '@shared/lib/seance.interface';
import { LienGroupeApiService } from '../../services/lien-groupe-api.service';
import { dateInputValue, Groupe, parseDateInput, Seance_VM } from '@shared/index';
import { CalendrierApiService } from '../../services/calendrier-api.service';
import { ErrorService } from '../../services/error.service';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { Router } from '@angular/router';
import { SeancePageVm } from '../../vm/seance-page.vm';
import { SeanceStore } from '../../store/seance.store';
import { SeanceMapper } from '../../mapper/seance.mapper';
import { ExcelExportService, ExcelColumn } from 'apps/assolutions-front/src/services/excel-export.service';

@Component({
  selector: 'app-seance-list',
  templateUrl: './seance-list.component.html',
  styleUrls: ['./seance-list.component.css', '../../list-ui.css', '../../planning-list.css', '../../action-buttons.css'],
  standalone: false,
})
export class SeanceListComponent {
  readonly estJourneeEntiere = estJourneeEntiere;
  @Input({ required: true }) vm!: SeancePageVm;
  @Input() isAdmin = false;
  @Input() hasRefreshAvailable = false;
  @Input() pendingCountLabel = '';
  @Output() refreshNow = new EventEmitter<void>();
  @Output() applyRefresh = new EventEmitter<void>();
  /** EXG-PP04-UX-02 : filtrer sur la vraie valeur de type_seance, pas cours_nom. */
  readonly seanceTypes = [
    { value: 'ENTRAINEMENT', label: $localize`:@@session.type.training:Cours` },
    { value: 'MATCH', label: $localize`:@@session.type.match:Match` },
    { value: 'SORTIE', label: $localize`:@@session.type.outing:Sortie` },
    { value: 'EVENEMENT', label: $localize`:@@session.type.event:Événement` },
  ] as const;
  /** EXG-35 : choix mobile, liste simple par défaut. */
  compactMobile = true;
  @Output() openSeance = new EventEmitter<number>();
  @Output() createSeance = new EventEmitter<boolean>();

  constructor(
    public readonly store: SeanceStore,
    private readonly mapper: SeanceMapper,
    private readonly excel: ExcelExportService,
    private readonly router: Router,
    private readonly calendrierApi: CalendrierApiService,
    private readonly lienGroupeApi: LienGroupeApiService,
  ) {}

  groupDraft: { objectId: number; saisonId: number; initialIds: number[]; groups: Groupe[] } | null = null;
  groupSaving = false;
  groupError = '';
  groupNotice = '';

  get editing(): boolean { return !!this.inline || !!this.groupDraft || this.inlineSaving || this.groupSaving; }
  get locked(): boolean { return this.editing || !!this.vm.action; }
  get advancedFilterCount(): number {
    const f = this.vm.filter;
    return Number(!!f.filter_prof) + Number(!!f.filter_lieu) + Number(!!f.filter_groupe);
  }

  trackItem(_index: number, item: Seance_VM): number { return item.id; }

  canEditGroups(item: Seance_VM): boolean {
    return this.isAdmin && !this.vm.readonly && !!this.vm.activeSaison?.active &&
      item.saison_id === this.vm.activeSaison.id && !this.vm.multiSelectMode;
  }

  beginGroupEdit(item: Seance_VM): void {
    if (!this.canEditGroups(item) || this.locked) return;
    const groups = [...new Map((item.groupes ?? []).map(g => [Number(g.id), { ...g }])).values()];
    this.groupDraft = { objectId: item.id, saisonId: item.saison_id, initialIds: groups.map(g => Number(g.id)), groups };
    this.groupError = '';
    this.groupNotice = '';
  }

  get groupOptions(): Groupe[] {
    return this.vm.refs.listeGroupe.filter(g => g.saison_id === this.groupDraft?.saisonId);
  }

  cancelGroupEdit(): void {
    if (!this.groupSaving) { this.groupDraft = null; this.groupError = ''; }
  }

  async saveGroupEdit(): Promise<void> {
    const draft = this.groupDraft;
    const item = this.vm.list.find(i => i.id === draft?.objectId);
    if (!draft || !item || !this.canEditGroups(item) || this.groupSaving || this.vm.action || this.vm.activeSaison?.id !== draft.saisonId) return;
    this.groupSaving = true;
    this.groupError = '';
    try {
      const groups = await this.lienGroupeApi.updatePlanningGroupes('séance', draft.objectId, draft.saisonId,
        draft.groups.map(g => Number(g.id)), draft.initialIds);
      this.store.applyGroupUpdate(draft.objectId, draft.saisonId, groups);
      this.groupDraft = null;
      this.groupNotice = $localize`:@@member.groupsSaved:Groupes enregistrés.`;
    } catch (error) {
      this.groupError = error instanceof Error ? error.message : $localize`:@@member.groupsSaveError:Enregistrement des groupes impossible. Actualisez la liste si nécessaire.`;
    } finally { this.groupSaving = false; }
  }

  inline: { id: number; nom: string; date: string; heure: string; duree: number; lieu: number; type: Seance_VM['type_seance']; typeLocked: boolean } | null = null;
  inlineSaving = false;
  inlineError = '';

  beginInline(item: Seance_VM): void {
    if (!this.isAdmin || this.vm.readonly || this.vm.multiSelectMode || this.locked) return;
    this.inlineError = '';
    this.inline = { id: item.id, nom: item.nom ?? '', date: dateInputValue(item.date_seance),
      heure: estJourneeEntiere(item) ? '00:00' : (item.heure_debut ?? '').slice(0, 5), duree: Number(item.duree_seance),
      lieu: item.lieu_id, type: item.type_seance, typeLocked: !!item.cours || item.type_seance === 'ENTRAINEMENT' };
  }

  cancelInline(): void {
    if (!this.inlineSaving) { this.inline = null; this.inlineError = ''; }
  }

  get inlineValid(): boolean {
    const d = this.inline;
    return !!d && d.nom.trim().length >= 4 && !!parseDateInput(d.date) &&
      !!this.calculerHeureFin(d.heure, d.duree) && d.duree >= 0 &&
      (this.vm.refs.listeLieu ?? []).some(l => Number(l.key) === Number(d.lieu));
  }

  async saveInline(): Promise<void> {
    const d = this.inline;
    if (!this.isAdmin || this.vm.multiSelectMode || !d || !this.inlineValid || this.inlineSaving) return;
    const date = parseDateInput(d.date);
    if (!date) return;
    this.inlineSaving = true;
    this.inlineError = '';
    try {
      const saved = await this.store.saveInlineSeance(d.id, {
        nom: d.nom.trim(), date_seance: date, heure_debut: d.heure, duree_seance: d.duree,
        lieu_id: Number(d.lieu), type_seance: d.type,
      });
      this.inline = null;
      if (saved.calendrier_id && window.confirm($localize`Synchroniser le calendrier Google lié, sans notification aux invités ?`)) {
        try {
          const result = await this.calendrierApi.sync(saved.calendrier_id, false);
          if (result.erreurs || result.restants) throw new Error('Synchronisation incomplète');
        } catch (error) {
          ErrorService.instance.emitChange(ErrorService.instance.CreateError('Google Agenda', error));
        }
      }
    } catch (error) {
      this.inlineError = error instanceof Error ? error.message : $localize`Enregistrement impossible.`;
    } finally { this.inlineSaving = false; }
  }

  isSelected(id: number): boolean {
    return (this.vm.selectedIds ?? []).includes(id);
  }

  toggleSelection(id: number): void {
    this.store.toggleSelectedSeance(id);
  }

  exportExcel(): void {
    // Exporter exactement les lignes visibles dans la liste, avec les filtres actifs.
    const rows = this.getFilteredSeances();
    const columns: ExcelColumn<Seance_VM>[] = [
      { header: $localize`:@@common.id:ID`, value: s => s.id },
      { header: $localize`:@@session.name:Séance`, value: s => s.nom ?? '' },
      { header: $localize`:@@course.name:Cours`, value: s => s.cours_nom ?? '' },
      { header: $localize`:@@session.type:Type`, value: s => this.seanceTypes.find(t => t.value === s.type_seance)?.label ?? s.type_seance ?? '' },
      { header: $localize`:@@session.date:Date`, value: s => this.dateOnly(s.date_seance) },
      { header: $localize`:@@session.start:Heure début`, value: s => estJourneeEntiere(s) ? "" : s.heure_debut },
      { header: $localize`:@@session.end:Heure fin`, value: s => estJourneeEntiere(s) ? "" : this.calculerHeureFin(s.heure_debut, s.duree_seance) },
      { header: $localize`Journée entière`, value: s => !!estJourneeEntiere(s) },
      { header: $localize`:@@course.duration:Durée`, value: s => s.duree_seance },
      { header: $localize`:@@place.name:Lieu`, value: s => s.lieu_nom ?? '' },
      { header: $localize`:@@group.list:Groupes`, value: s => (s.groupes ?? []).map(g => g.nom).join(', ') },
      {
        header: $localize`:@@teacher.list:Professeurs`,
        value: s => this.getProfesseursLabel(s),
      },
      { header: $localize`:@@session.status:Statut`, value: s => this.getStatusLabel(s.statut) },
      { header: $localize`:@@member.minAge:Âge minimum`, value: s => s.age_minimum },
      { header: $localize`:@@member.maxAge:Âge maximum`, value: s => s.age_maximum },
      { header: $localize`:@@place.maximum:Places maximum`, value: s => s.place_maximum },
      { header: $localize`:@@trial.allowed:Essai possible`, value: s => s.essai_possible },
      { header: $localize`:@@trial.maximum:Nb essais`, value: s => s.essai_possible ? s.nb_essai_possible : null },
      { header: $localize`:@@meeting.point:RDV`, value: s => s.rdv },
      { header: $localize`:@@session.info:Informations`, value: s => s.info_seance },
      { header: $localize`:@@attendance.display:Afficher présents`, value: s => s.afficher_present },
      { header: $localize`:@@convocation.nominative:Convocation nominative`, value: s => s.convocation_nominative },
    ];
    this.excel.export('seances', rows, columns);
  }

  private dateOnly(value: Date | string | null | undefined): string {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (isNaN(date.getTime())) return '';
    return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
  }

  toggleMultiSelectMode(): void {
    if (this.locked) return;
    this.cancelInline();
    this.store.toggleMultiSelectMode();
  }

  async deleteSelection(): Promise<void> {
    const count = this.vm.selectedIds?.length ?? 0;
    if (!count) return;
    const confirmDelete = window.confirm(
      count === 1
        ? $localize`:@@session.deleteOne:Voulez-vous supprimer la séance sélectionnée ?`
        : $localize`:@@session.deleteMany:Voulez-vous supprimer les ${count}:COUNT: séances sélectionnées ?`,
    );
    if (!confirmDelete) return;
    await this.store.deleteSelectedSeances();
  }

  sort(type: 'nom' | 'date' | 'cours' | 'lieu'): void {
    const nextSens = this.vm.selectedSort === type && this.vm.selectedSortSens === 'ASC' ? 'DESC' : 'ASC';
    this.store.applySort(type, nextSens);
  }

  open(item: Seance_VM): void {
    if (!this.locked) this.openSeance.emit(item.id);
  }

  openMaSeance(item: Seance_VM, event?: Event): void {
    event?.stopPropagation();
    if (!this.locked && !this.vm.multiSelectMode) void this.router.navigate(['/ma-seance'], { queryParams: { id: item.id } });
  }

  openAttendance(item: Seance_VM, event?: Event): void {
    event?.stopPropagation();
    void this.router.navigate(['/ma-seance'], {
      queryParams: { id: item.id, vue: 'presents' },
    });
  }

  getFilteredSeances(): Seance_VM[] {
    const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const tokens = normalize(this.vm.filter.filter_nom ?? '').split(/\s+/).filter(Boolean);
    const after = this.vm.filter.filter_date_apres ? dateInputValue(this.vm.filter.filter_date_apres) : '';
    const before = this.vm.filter.filter_date_avant ? dateInputValue(this.vm.filter.filter_date_avant) : '';
    return (this.vm.list ?? []).filter((seance) =>
      tokens.every(token => normalize(seance.nom ?? '').includes(token)) &&
      (!this.vm.filter.filter_lieu || seance.lieu_nom === this.vm.filter.filter_lieu) &&
      (!before || (!!dateInputValue(seance.date_seance) && dateInputValue(seance.date_seance) <= before)) &&
      (!after || (!!dateInputValue(seance.date_seance) && dateInputValue(seance.date_seance) >= after)) &&
      (!this.vm.filter.filter_statut || seance.statut === this.vm.filter.filter_statut) &&
      (!this.vm.filter.filter_type || seance.type_seance === this.vm.filter.filter_type) &&
      (!this.vm.filter.filter_groupe || (seance.groupes ?? []).some((x: any) =>
        x.nom === this.vm.filter.filter_groupe)) &&
      (!this.vm.filter.filter_prof || (seance.seanceProfesseurs ?? []).some((x: any) =>
        `${x.prenom ?? x.personne?.prenom ?? ''} ${x.nom ?? x.personne?.nom ?? ''}`
          .toLowerCase()
          .includes(this.vm.filter.filter_prof!.toLowerCase()))),
    );
  }

  calculerHeureFin(heureDebut: string, duree: number): string {
    return this.mapper.calculerHeureFin(heureDebut, duree);
  }

  clearFilters(): void {
    this.vm.filter.reset();
  }

  getTypeLabel(seance: Seance_VM): string {
    if (seance.cours && seance.cours_nom) return seance.cours_nom;
    switch (seance.type_seance) {
      case 'ENTRAINEMENT': return $localize`:@@session.type.training:Cours`;
      case 'SORTIE': return $localize`:@@session.type.outing:Sortie`;
      case 'MATCH': return $localize`:@@session.type.match:Match`;
      case 'EVENEMENT': return $localize`:@@session.type.event:Événement`;
      default: return seance.type_seance ?? '';
    }
  }

  getStatusLabel(status: string | null | undefined): string {
    switch (status) {
      case 'prévue': return $localize`:@@session.status.planned:Prévue`;
      case 'réalisée': return $localize`:@@session.status.completed:Réalisée`;
      case 'annulée': return $localize`:@@session.status.cancelled:Annulée`;
      default: return status ?? '';
    }
  }

  getProfesseursLabel(seance: Seance_VM): string {
    return (seance.seanceProfesseurs ?? [])
      .map((x: any) => `${x.prenom ?? x.personne?.prenom ?? ''} ${x.nom ?? x.personne?.nom ?? ''}`.trim())
      .filter(Boolean)
      .join(', ');
  }

  getGroupesLabel(seance: Seance_VM): string {
    return (seance.groupes ?? []).map((g: any) => g.nom).filter(Boolean).join(', ');
  }

  getStatutClass(seance: Seance_VM): string {
    switch (seance.statut) {
      case 'prévue': return 'is-info is-light';
      case 'réalisée': return 'is-success is-light';
      case 'annulée': return 'is-danger is-light';
      default: return 'is-light';
    }
  }
}
