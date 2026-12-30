import { LienGroupeApiService } from '../../services/lien-groupe-api.service';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { calculerHeureFin, Cours_VM, Groupe } from '@shared/index';
import { CoursPageVm } from '../../vm/cours-page.vm';
import { CoursStore } from '../../store/cours.store';
import { ExcelExportService, ExcelColumn } from 'apps/assolutions-front/src/services/excel-export.service';

@Component({
  selector: 'app-cours-list',
  templateUrl: './cours-list.component.html',
  styleUrls: ['./cours-list.component.css', '../../list-ui.css', '../../planning-list.css', '../../action-buttons.css'],
  standalone: false,
})
export class CoursListComponent {
  @Input({ required: true }) vm!: CoursPageVm;
  @Input() isAdmin = false;
  @Input() hasRefreshAvailable = false;
  @Input() pendingCountLabel = '';
  @Output() refreshNow = new EventEmitter<void>();
  @Output() applyRefresh = new EventEmitter<void>();
  /** EXG-35 : choix mobile, liste simple par défaut. */
  compactMobile = true;
  @Output() openCours = new EventEmitter<number>();
  @Output() createCours = new EventEmitter<void>();

  constructor(
    public readonly store: CoursStore,
    private readonly excel: ExcelExportService,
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
    return Number(!!f.filter_prof) + Number(!!f.filter_lieu);
  }

  trackItem(_index: number, item: Cours_VM): number { return item.id; }

  canEditGroups(item: Cours_VM): boolean {
    return this.isAdmin && !this.vm.readonly && !!this.vm.activeSaison?.active &&
      item.saison_id === this.vm.activeSaison.id && !this.vm.multiSelectMode;
  }

  beginGroupEdit(item: Cours_VM): void {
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
      const groups = await this.lienGroupeApi.updatePlanningGroupes('cours', draft.objectId, draft.saisonId,
        draft.groups.map(g => Number(g.id)), draft.initialIds);
      this.store.applyGroupUpdate(draft.objectId, draft.saisonId, groups);
      this.groupDraft = null;
      this.groupNotice = $localize`:@@member.groupsSaved:Groupes enregistrés.`;
    } catch (error) {
      this.groupError = error instanceof Error ? error.message : $localize`:@@member.groupsSaveError:Enregistrement des groupes impossible. Actualisez la liste si nécessaire.`;
    } finally { this.groupSaving = false; }
  }

  inline: { id: number; nom: string; heure: string; duree: number; lieu: number } | null = null;
  inlineSaving = false;
  inlineError = '';

  beginInline(item: Cours_VM): void {
    if (!this.isAdmin || this.vm.readonly || this.vm.multiSelectMode || this.locked) return;
    this.inlineError = '';
    this.inline = { id: item.id, nom: item.nom ?? '', heure: (item.heure ?? '').slice(0, 5),
      duree: Number(item.duree), lieu: item.lieu_id };
  }

  cancelInline(): void {
    if (!this.inlineSaving) { this.inline = null; this.inlineError = ''; }
  }

  get inlineValid(): boolean {
    const d = this.inline;
    return !!d && d.nom.trim().length >= 4 && !!calculerHeureFin(d.heure, d.duree) && d.duree >= 0 &&
      (this.vm.refs.listeLieu ?? []).some(l => Number(l.key) === Number(d.lieu));
  }

  async saveInline(): Promise<void> {
    const d = this.inline;
    if (!this.isAdmin || this.vm.multiSelectMode || !d || !this.inlineValid || this.inlineSaving) return;
    this.inlineSaving = true;
    this.inlineError = '';
    try {
      await this.store.saveInlineCours(d.id, { nom: d.nom.trim(), heure: d.heure, duree: d.duree, lieu_id: Number(d.lieu) });
      this.inline = null;
    } catch (error) {
      this.inlineError = error instanceof Error ? error.message : $localize`Enregistrement impossible.`;
    } finally { this.inlineSaving = false; }
  }

  isSelected(id: number): boolean {
    return (this.vm.selectedIds ?? []).includes(id);
  }

  toggleSelection(id: number): void {
    this.store.toggleSelectedCours(id);
  }

  toggleMultiSelectMode(): void {
    if (this.locked) return;
    this.cancelInline();
    this.store.toggleMultiSelectMode();
  }

  exportExcel(): void {
    const rows = this.getFilteredCours();

    const columns: ExcelColumn<Cours_VM>[] = [
      { header: $localize`:@@common.id:ID`, value: c => c.id },
      { header: $localize`:@@course.name:Cours`, value: c => c.nom },
      { header: $localize`:@@course.day:Jour`, value: c => c.jour_semaine },
      { header: $localize`:@@common.time:Heure`, value: c => c.heure },
      { header: $localize`:@@course.duration:Durée`, value: c => c.duree },
      { header: $localize`:@@place.name:Lieu`, value: c => c.lieu?.nom ?? '' },
      {
        header: $localize`:@@group.list:Groupes`,
        value: c => (c.groupes ?? []).map(g => g.nom).join(', '),
      },
      {
        header: $localize`:@@teacher.list:Professeurs`,
        value: c => (c.professeursCours ?? [])
          .map(p => `${p.prenom ?? ''} ${p.nom ?? ''}`.trim())
          .join(', '),
      },
      {
        header: $localize`:@@course.season:Saison`,
        value: c => this.vm.refs?.listeSaison?.find(s => s.id === c.saison_id)?.nom ?? '',
      },
      { header: $localize`:@@member.minAge:Âge minimum`, value: c => c.age_minimum },
      { header: $localize`:@@member.maxAge:Âge maximum`, value: c => c.age_maximum },
      { header: $localize`:@@place.maximum:Places maximum`, value: c => c.place_maximum },
      { header: $localize`:@@trial.allowed:Essai possible`, value: c => c.essai_possible },
      { header: $localize`:@@meeting.point:RDV`, value: c => c.rdv },
      { header: $localize`:@@attendance.display:Afficher présents`, value: c => c.afficher_present },
      { header: $localize`:@@convocation.nominative:Convocation nominative`, value: c => c.convocation_nominative },
    ];

    this.excel.export('cours', rows, columns);
  }

  async deleteSelection(): Promise<void> {
    const count = this.vm.selectedIds?.length ?? 0;
    if (!count) return;

    const confirmDelete = window.confirm(
      count === 1
        ? $localize`:@@course.deleteOne:Voulez-vous supprimer le cours sélectionné ?`
        : $localize`:@@course.deleteMany:Voulez-vous supprimer les ${count}:COUNT: cours sélectionnés ?`,
    );

    if (!confirmDelete) return;
    await this.store.deleteSelectedCours();
  }

  sort(type: 'nom' | 'jour' | 'lieu'): void {
    const nextSens =
      this.vm.selectedSort === type && this.vm.selectedSortSens === 'ASC'
        ? 'DESC'
        : 'ASC';

    this.store.applySort(type, nextSens);
  }

  open(item: Cours_VM): void {
    if (!this.locked) this.openCours.emit(item.id);
  }

  clearFilters(): void {
    this.vm.filter.reset();
  }

  getFilteredCours(): Cours_VM[] {
    const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const tokens = normalize(this.vm.filter.filter_nom ?? '').split(/\s+/).filter(Boolean);
    return (this.vm.list ?? []).filter((cours) => {
      return (
        tokens.every(token => normalize(cours.nom ?? '').includes(token)) &&
        (!this.vm.filter.filter_jour ||
          (cours.jour_semaine ?? '').toLowerCase() === this.vm.filter.filter_jour.toLowerCase()) &&
        (!this.vm.filter.filter_lieu || cours.lieu_id === this.vm.filter.filter_lieu) &&
        (!this.vm.filter.filter_prof || cours.prof_principal_id === this.vm.filter.filter_prof) &&
        (!this.vm.filter.filter_groupe ||
          (cours.groupes ?? []).some((g: any) =>
            g.nom === this.vm.filter.filter_groupe,
          ))
      );
    });
  }

  calculerHeureFin = calculerHeureFin;

  getJourLabel(jour: string): string {
    switch ((jour ?? '').toLowerCase()) {
      case 'lundi': return $localize`:@@weekday.monday:Lundi`;
      case 'mardi': return $localize`:@@weekday.tuesday:Mardi`;
      case 'mercredi': return $localize`:@@weekday.wednesday:Mercredi`;
      case 'jeudi': return $localize`:@@weekday.thursday:Jeudi`;
      case 'vendredi': return $localize`:@@weekday.friday:Vendredi`;
      case 'samedi': return $localize`:@@weekday.saturday:Samedi`;
      case 'dimanche': return $localize`:@@weekday.sunday:Dimanche`;
      default: return jour ?? '';
    }
  }

  getProfesseurLabel(cours: Cours_VM): string {
    const prof = (this.vm.refs.listeProf ?? []).find((x) => x.key === cours.prof_principal_id);
    return prof?.value ?? '';
  }

  getLieuLabel(cours: Cours_VM): string {
    if (cours.lieu?.nom) return cours.lieu.nom;
    return (this.vm.refs.listeLieu ?? []).find((x) => x.key === cours.lieu_id)?.value ?? '';
  }

  getGroupesLabel(cours: Cours_VM): string {
    return (cours.groupes ?? []).map((g: any) => g.nom).filter(Boolean).join(', ');
  }
}
