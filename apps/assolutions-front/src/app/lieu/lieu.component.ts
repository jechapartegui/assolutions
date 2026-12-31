import { ElementRef, inject } from '@angular/core';
import { revealFormFeedback } from '../../services/form-feedback';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Lieu_VM } from '@shared/lib/lieu.interface';
import { DataEsEquipment, dataEsName } from '@shared/lib/data-es';
import { ApiError } from '../../services/api-client.service';
import { Adresse } from '@shared/lib/adresse.interface';
import { LieuStore } from '../../store/lieu.store';
import { ExcelColumn, ExcelExportService } from '../../services/excel-export.service';

@Component({
  standalone: false,
  selector: 'app-lieu',
  templateUrl: './lieu.component.html',
  styleUrls: ['../../record-form.css', '../../action-buttons.css', './lieu.component.css'],
})
export class LieuComponent implements OnInit {
  saving = false;
  dataEsError = '';
  private readonly feedbackHost = inject<ElementRef<HTMLElement>>(ElementRef);
  private revealError(): void { revealFormFeedback(this.feedbackHost.nativeElement); }
  attempted = false;
  get linkedElsewhere(): string[] { return this.vm.list.filter(lieu => lieu.id !== this.Item?.id && !!lieu.data_es_id).map(lieu => lieu.data_es_id!); }
  constructor(public store: LieuStore,private readonly excel: ExcelExportService, private readonly route: ActivatedRoute) {}

  async ngOnInit(): Promise<void> {
    const guided = this.route.snapshot.queryParamMap.get('retour') === '/menu-admin';
    await this.store.init(guided);
    if (guided && this.route.snapshot.queryParamMap.get('creation') === '1' && !this.vm.list.length) this.create();
  }

  get vm() {
    return this.store.vm();
  }

  get Liste(): Lieu_VM[] {
    return this.vm.filteredList ?? [];
  }

  get Item(): Lieu_VM | null {
    return this.vm.editLieu;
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
    return !!this.Item && this.vm.isValid && !this.saving;
  }

  trackById = (_: number, item: Lieu_VM) => item.id;

  refresh(): void {
    this.store.refresh();
  }

  create(): void {
    this.attempted = false;
    this.dataEsError = '';
    this.store.createLieu();
  }

  editLieu(lieu: Lieu_VM): void {
    this.attempted = false;
    this.dataEsError = '';
    this.store.editLieu(lieu.id);
  }

  retour(): void {
    this.attempted = false;
    if (this.saving) return;
    this.dataEsError = '';
    this.store.cancelEdit();
  }

  cancel(): void {
    this.attempted = false;
    if (this.saving) return;
    this.dataEsError = '';
    this.store.cancelEdit();
  }

  setEditMode(): void {
    this.attempted = false;
    this.store.setEditMode(true);
  }

  async save(): Promise<void> {
    this.attempted = true;
    if (!this.canSave) { this.revealError(); return; }
    this.saving = true;
    this.dataEsError = '';
    try { await this.store.saveEditedLieu(); this.attempted = false; }
    catch (error) { this.dataEsError = this.errorMessage(error); this.revealError(); }
    finally { this.saving = false; }
  }

  chooseDataEs(item: DataEsEquipment): void {
    const current = this.Item;
    if (!current || this.readonly || this.saving) return;
    if (this.linkedElsewhere.includes(item.equipment_id)) {
      this.dataEsError = $localize`:@@dataes149.duplicate:Cet équipement est déjà rattaché à un autre lieu du projet.`;
      return;
    }
    const hasAddress = !![current.adresse?.Street, current.adresse?.PostCode, current.adresse?.City].some(v=>v?.trim());
    this.dataEsError = '';
    this.store.patchEditedLieu({
      data_es_id: item.equipment_id,
      data_es: item,
      nom: (current.nom ?? '').trim() ? current.nom : dataEsName(item),
      adresse: hasAddress ? current.adresse : { ...item.address } as Adresse,
    });
  }

  unlinkDataEs(): void {
    if (this.readonly || this.saving) return;
    this.dataEsError = '';
    this.store.patchEditedLieu({data_es_id:null, data_es:null});
  }

  async refreshDataEs(): Promise<void> {
    if (!this.Item?.id || !this.Item.data_es_id || this.saving || !this.readonly) return;
    this.saving = true;
    this.dataEsError = '';
    try { await this.store.refreshDataEs(this.Item.id); }
    catch (error) { this.dataEsError = this.errorMessage(error); }
    finally { this.saving = false; }
  }

  private errorMessage(error: unknown): string {
    if (error instanceof ApiError) {
      if (error.code === 'DATA_ES_DUPLICATE') return $localize`:@@dataes149.duplicate:Cet équipement est déjà rattaché à un autre lieu du projet.`;
      if (error.code === 'DATA_ES_NOT_FOUND') return $localize`:@@dataes149.notFound:Équipement absent du référentiel. Le lieu local peut être conservé.`;
      if (error.code === 'DATA_ES_UNAVAILABLE') return $localize`:@@dataes149.saveUnavailable:Data ES est indisponible. Réessayez ou dissociez la référence pour enregistrer manuellement.`;
    }
    return $localize`:@@dataes149.saveError:Impossible d’enregistrer ou d’actualiser le lieu. Réessayez.`;
  }

  delete(lieu: Lieu_VM): void {
    if (!window.confirm($localize`Voulez-vous supprimer ce lieu ?`)) return;
    this.store.deleteLieu(lieu.id);
  }

  updateNom(value: string): void {
    this.dataEsError = '';
    this.store.patchEditedLieu({ nom: value });
  }

  updateAdresseField(field: 'Street' | 'PostCode' | 'City', value: string): void {
    const current = this.Item;
    if (!current) return;

    const adresse = {
      ...(current.adresse ?? {}),
      [field]: value,
    } as Adresse;

    this.store.patchEditedLieu({ adresse } as Partial<Lieu_VM>);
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
    if (!window.confirm($localize`Supprimer les lieux sélectionnés ?`)) return;
    this.store.deleteSelected();
  }

  copierSelection(): void {
    this.store.duplicateSelected();
  }

  getAdresseLabel(lieu: Lieu_VM): string {
    return this.store.formatAdresse(lieu.adresse);
  }

  exportExcel(): void {
    const rows = this.Liste;
  
  const columns: ExcelColumn<Lieu_VM>[] = [
    { header: $localize`:@@common.id:ID`, value: a => a.id },
    { header: $localize`:@@location.name:Nom`, value: a => a.nom },
   
    {
      header: $localize`:@@address.full:Adresse`,
      value: a =>
        [
          a.adresse?.Street,
          a.adresse?.PostCode,
          a.adresse?.City,
          a.adresse?.Country
        ]
        .filter(Boolean)
        .join(' ')
    },
  

  ];
  
    this.excel.export('lieux', rows, columns);
  }
}