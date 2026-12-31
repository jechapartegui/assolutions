import { ElementRef, inject } from '@angular/core';
import { revealFormFeedback } from '../../services/form-feedback';
import { ErrorService } from '../../services/error.service';
import { parseDateInput } from '@shared/index';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { SaisonStore } from '../../store/saison.store';
import { Saison_VM } from '../../vm/saison-page.vm';
import { ExcelColumn, ExcelExportService } from '../../services/excel-export.service';

@Component({
  standalone: false,
  selector: 'app-saison',
  templateUrl: './saison.component.html',
  styleUrls: ['../../record-form.css', './saison.component.css'],
})
export class SaisonComponent implements OnInit {
  saving = false;
  private readonly feedbackHost = inject<ElementRef<HTMLElement>>(ElementRef);
  private revealError(): void { revealFormFeedback(this.feedbackHost.nativeElement); }
  attempted = false;
  formError = '';
  resetFeedback(): void { this.attempted = false; this.formError = ''; }
  get validationMessages(): string[] {
    const item = this.Item;
    if (!this.attempted || !item || !this.edit) return [];
    const messages: string[] = [];
    if ((item.nom ?? '').trim().length < 3) messages.push($localize`:@@feedback150.seasonName:Le nom de la saison doit contenir au moins 3 caractères.`);
    if (!parseDateInput(item.date_debut) || !parseDateInput(item.date_fin)) messages.push($localize`:@@feedback150.seasonDates:Les deux dates de la saison doivent être valides.`);
    else if (item.date_debut > item.date_fin) messages.push($localize`:@@feedback150.period:La date de fin doit être égale ou postérieure à la date de début.`);
    if (item.saison_precedente === item.id) messages.push($localize`:@@feedback150.seasonPrevious:Une saison ne peut pas être sa propre saison précédente.`);
    return messages;
  }
  constructor(
    public store: SaisonStore,
    private readonly excel: ExcelExportService,
    private readonly route: ActivatedRoute,
  ) {}

  private get guided(): boolean { return this.route.snapshot.queryParamMap.get('retour') === '/menu-admin'; }

  async ngOnInit(): Promise<void> {
    await this.store.init(this.guided);
    if (this.guided && this.route.snapshot.queryParamMap.get('creation') === '1' && !this.vm.list.length) this.create();
  }

  get vm() {
    return this.store.vm();
  }

  get Liste(): Saison_VM[] {
    return this.vm.filteredList ?? [];
  }

  get Item(): Saison_VM | null {
    return this.vm.editSaison;
  }

  get loading(): boolean {
    return this.vm.loading;
  }

  get refreshing(): boolean {
    return this.vm.refreshing;
  }

  get readonly(): boolean {
    return this.vm.readonly;
  }

  get edit(): boolean {
    return !this.vm.readonly;
  }

  get hasSelection(): boolean {
    return (this.vm.selectedIds?.length ?? 0) > 0;
  }

  get canSave(): boolean {
    return !!this.Item && this.vm.isValid;
  }

  get availablePreviousSaisons(): Saison_VM[] {
    return this.store.getAvailablePreviousSaisons(this.Item?.id ?? 0);
  }

  trackById = (_: number, item: Saison_VM) => item.id;

  refresh(): void {
    this.store.refresh();
  }

  create(): void {
    if (this.saving) return;
    this.resetFeedback();
    this.store.createSaison();
    if (this.guided) this.store.patchEditedSaison({ inscriptions_ouvertes: false });
  }

  editSaison(saison: Saison_VM): void {
    if (this.saving) return;
    this.resetFeedback();
    this.store.editSaison(saison.id);
  }

  retour(): void {
    if (this.saving) return;
    this.resetFeedback();
    this.store.cancelEdit();
  }

  cancel(): void {
    if (this.saving) return;
    this.resetFeedback();
    this.store.cancelEdit();
  }

  setEditMode(): void {
    if (this.saving) return;
    this.resetFeedback();
    this.store.setEditMode(true);
  }

  async save(): Promise<void> {
    if (this.saving || !this.Item) return;
    this.attempted = true;
    this.formError = '';
    if (!this.canSave) { this.revealError(); return; }
    this.saving = true;
    try { await this.store.saveEditedSaison(); this.resetFeedback(); }
    catch (error) { this.formError = ErrorService.instance.getMessage(error); this.revealError(); }
    finally { this.saving = false; }
  }

  delete(saison: Saison_VM): void {
    if (saison.active) {
      window.alert($localize`Impossible de supprimer la saison active.`);
      return;
    }

    if (!window.confirm($localize`Voulez-vous supprimer cette saison ?`)) return;
    this.store.deleteSaison(saison.id);
  }

  setActive(saison: Saison_VM): void {
    if (saison.active) return;

    if (!window.confirm($localize`Définir cette saison comme saison active ?`)) return;
    this.store.setActiveSaison(saison.id);
  }

  updateNom(value: string): void {
    this.store.patchEditedSaison({ nom: value });
  }

  updateDateDebut(value: string): void {
    this.store.patchEditedSaison({ date_debut: value });
  }

  updateDateFin(value: string): void {
    this.store.patchEditedSaison({ date_fin: value });
  }

  updateSaisonPrecedente(value: string | number | null): void {
    const id = value === null || value === '' ? undefined : Number(value);
    this.store.patchEditedSaison({
      saison_precedente: Number.isFinite(id) && id > 0 ? id : undefined,
    });
  }

  updateInscriptionsOuvertes(value: boolean): void {
    this.store.patchEditedSaison({ inscriptions_ouvertes: !!value });
  }

  updateTarifAvantGroupes(value: boolean): void {
    this.store.patchEditedSaison({ tarif_avant_groupes: !!value });
  }

  filter(value: string): void {
    this.store.setFilterNom(value);
  }

  clearFilter(): void {
    this.store.clearFilter();
  }

  sortNom(): void {
    this.store.sortBy('nom');
  }

  sortDateDebut(): void {
    this.store.sortBy('date_debut');
  }

  toggleSelection(id: number, checked: boolean): void {
    this.store.toggleSelection(id, checked);
  }

  toggleSelectAll(checked: boolean): void {
    this.store.toggleSelectAll(checked);
  }

  isSelected(id: number): boolean {
    return this.store.isSelected(id);
  }

  clearSelection(): void {
    this.store.clearSelection();
  }

  supprimerSelection(): void {
    if (!window.confirm($localize`Supprimer les saisons sélectionnées ?`)) return;
    this.store.deleteSelected();
  }

  copierSelection(): void {
    this.store.duplicateSelected();
  }

  previousLabel(saison: Saison_VM | null | undefined): string {
    return this.store.getPreviousLabel(saison);
  }

  exportExcel(): void {
    const rows = this.Liste;

    const columns: ExcelColumn<Saison_VM>[] = [
      { header: $localize`:@@common.id:ID`, value: s => s.id },
      { header: $localize`:@@season.name:Nom`, value: s => s.nom },
      { header: $localize`:@@season.active:Active`, value: s => s.active ? 'Oui' : 'Non' },
      { header: $localize`:@@season.start:Date début`, value: s => s.date_debut },
      { header: $localize`:@@season.end:Date fin`, value: s => s.date_fin },
      { header: $localize`:@@season.previous:Saison précédente`, value: s => this.previousLabel(s) },
      {
        header: $localize`Tarif avant groupes`,
        value: s => s.tarif_avant_groupes ? 'Oui' : 'Non',
      },
    ];

    this.excel.export('saisons', rows, columns);
  }
}
