import { dateInputValue, parseDateInput } from '@shared/index';
import { PersonneDataStore } from '../../../data-store/personne-data.store';
/* eslint-disable @nx/enforce-module-boundaries */
import { LienGroupe_VM } from '@shared/lib/groupes.interface';
import { LienGroupeApiService } from '../../../services/lien-groupe-api.service';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ExcelColumn, ExcelExportService } from 'apps/assolutions-front/src/services/excel-export.service';
import { PersonneApiService } from 'apps/assolutions-front/src/services/personne-api.service';
import { AdherentStore } from 'apps/assolutions-front/src/store/adherent.store';
import { AdherentListItem_VM, AdherentPageVm } from 'apps/assolutions-front/src/vm/adherent-page.vm';

@Component({
  selector: 'app-adherent-list',
  templateUrl: './adherent-list.component.html',
  styleUrls: ['./adherent-list.component.css', '../../../list-ui.css', '../../../action-buttons.css'],
  standalone: false,
})
export class AdherentListComponent {
  @Input({ required: true }) vm!: AdherentPageVm;
  @Input() isAdmin = false;
  @Input() hasRefreshAvailable = false;
  @Input() pendingCountLabel = '';
  @Input() canRefresh = true;
  @Output() refreshNow = new EventEmitter<void>();
  @Output() applyRefresh = new EventEmitter<void>();
  /** EXG-35 : choix mobile, liste simple par défaut. */
  compactMobile = true;
  @Output() openAdherent = new EventEmitter<number>();
  @Output() createAdherent = new EventEmitter<void>();

  selectedPhoto: { src: string; label: string } | null = null;
  exportFfrsLoading = false;

  constructor(
    public readonly store: AdherentStore,
    private readonly excel: ExcelExportService,
    private readonly personneApi: PersonneApiService,
    private readonly personneDataStore: PersonneDataStore,
    private readonly lienGroupeApi: LienGroupeApiService,
  ) {}

  groupDraft: { personId: number; saisonId: number; initialIds: number[]; groups: LienGroupe_VM[] } | null = null;
  groupSaving = false;
  groupError = '';
  groupNotice = '';

  get editing(): boolean { return !!this.inline || !!this.groupDraft || this.inlineSaving || this.groupSaving; }

  canEditGroups(item: AdherentListItem_VM): boolean {
    return this.isAdmin && !!this.vm.activeSaison?.active && item.inscrit && !item.archive && !this.vm.multiSelectMode;
  }

  beginGroupEdit(item: AdherentListItem_VM): void {
    if (!this.canEditGroups(item) || this.editing) return;
    const groups = [...new Map((item.groupesActifs ?? []).map(g => [g.id, { ...g }])).values()];
    this.groupDraft = { personId: item.id, saisonId: this.vm.activeSaison!.id,
      initialIds: groups.map(g => g.id), groups };
    this.groupError = '';
    this.groupNotice = '';
  }

  get availableGroups() {
    const draft = this.groupDraft;
    if (!draft) return [];
    return this.vm.refs.liste_groupe_filter.filter(g => g.saison_id === draft.saisonId && !draft.groups.some(x => x.id === g.id));
  }

  addGroup(value: number | string): void {
    if (!this.groupDraft || this.groupSaving) return;
    const group = this.availableGroups.find(g => g.id === Number(value));
    if (group) this.groupDraft.groups.push({ id: group.id, nom: group.nom, id_lien: 0 });
  }

  removeGroup(id: number): void {
    if (this.groupDraft && !this.groupSaving) this.groupDraft.groups = this.groupDraft.groups.filter(g => g.id !== id);
  }

  cancelGroupEdit(): void {
    if (!this.groupSaving) { this.groupDraft = null; this.groupError = ''; }
  }

  async saveGroupEdit(): Promise<void> {
    const draft = this.groupDraft;
    const item = this.vm.list.find(i => i.id === draft?.personId);
    if (!draft || !item || !this.canEditGroups(item) || this.groupSaving || this.vm.activeSaison?.id !== draft.saisonId) return;
    this.groupSaving = true;
    this.groupError = '';
    try {
      const groups = await this.lienGroupeApi.updateGroupesForPersonne(draft.personId, draft.saisonId,
        draft.groups.map(g => g.id), draft.initialIds);
      this.store.applyGroupUpdate(draft.personId, draft.saisonId, groups);
      this.groupDraft = null;
      this.groupNotice = $localize`:@@member.groupsSaved:Groupes enregistrés.`;
    } catch (error) {
      this.groupError = error instanceof Error ? error.message : $localize`:@@member.groupsSaveError:Enregistrement des groupes impossible. Actualisez la liste si nécessaire.`;
    } finally { this.groupSaving = false; }
  }

  get advancedFilterCount(): number {
    const f = this.vm.filter;
    return Number(f.filter_archive !== null) + Number(f.filter_sexe !== null) +
      Number(!!f.filter_date_naissance_apres) + Number(!!f.filter_date_naissance_avant);
  }

  trackMember(_index: number, item: AdherentListItem_VM): number { return item.id; }

  inline: { id: number; nom: string; prenom: string; surnom: string; date: string } | null = null;
  inlineSaving = false;
  inlineError = '';
  get todayDate(): string { return dateInputValue(new Date()); }

  beginInline(item: AdherentListItem_VM): void {
    if (!this.isAdmin || this.vm.multiSelectMode || this.editing) return;
    this.inlineError = '';
    this.inline = { id: item.id, nom: item.nom ?? '', prenom: item.prenom ?? '',
      surnom: item.surnom ?? '', date: dateInputValue(item.date_naissance) };
  }

  cancelInline(): void {
    if (!this.inlineSaving) { this.inline = null; this.inlineError = ''; }
  }

  get inlineValid(): boolean {
    const d = this.inline;
    return !!d && d.nom.trim().length >= 2 && d.prenom.trim().length >= 2 &&
      !!parseDateInput(d.date) && d.date >= '1900-01-01' && d.date <= this.todayDate;
  }

  async saveInline(): Promise<void> {
    const d = this.inline;
    const saisonId = this.vm.activeSaison?.id ?? 0;
    if (!this.isAdmin || this.vm.multiSelectMode || !d || !saisonId || !this.inlineValid || this.inlineSaving) return;
    this.inlineSaving = true;
    this.inlineError = '';
    try {
      await this.personneDataStore.update(d.id, { last_name: d.nom.trim(), first_name: d.prenom.trim(),
        nickname: d.surnom.trim() || null, date_naissance: d.date });
      this.inline = null;
      await this.store.refreshNow(saisonId);
    } catch (error) {
      this.inlineError = error instanceof Error ? error.message : $localize`Enregistrement impossible.`;
    } finally { this.inlineSaving = false; }
  }

  isSelected(id: number): boolean {
    return (this.vm.selectedIds ?? []).includes(id);
  }

  openPhoto(event: Event, adherent: AdherentListItem_VM): void {
    event.stopPropagation();
    if (!adherent.photo) return;
    this.selectedPhoto = {
      src: adherent.photo,
      label: adherent.libelle || `${adherent.prenom ?? ''} ${adherent.nom ?? ''}`.trim() || 'Photo adhérent',
    };
  }

  closePhoto(): void {
    this.selectedPhoto = null;
  }

  async exportExcel(): Promise<void> {
    const rows = this.getFilteredAdherent();
    const ids = rows.map((a) => Number(a.id)).filter((id) => Number.isInteger(id) && id > 0);
    const representants = ids.length
      ? await this.personneApi.listRepresentantsLegauxByIds(ids)
      : {};

    type ExportRow = {
      adherent: AdherentListItem_VM;
      representantsLegaux: any[];
    };
    const exportRows: ExportRow[] = rows.map((row) => ({
      adherent: row,
      representantsLegaux: representants[Number(row.id)] ?? [],
    }));

    const columns: ExcelColumn<ExportRow>[] = [
      { header: $localize`:@@common.id:ID`, value: a => a.adherent.id },
      { header: $localize`:@@person.lastname:Nom`, value: a => a.adherent.nom },
      { header: $localize`:@@person.firstname:Prénom`, value: a => a.adherent.prenom },
      { header: $localize`:@@person.nickname:Surnom`, value: a => a.adherent.surnom },
      {
        header: $localize`:@@common.label:Libellé`,
        value: a => a.adherent.libelle || `${a.adherent.prenom ?? ''} ${a.adherent.nom ?? ''}`.trim()
      },
      {
        header: $localize`:@@person.birthdate:Date de naissance`,
        value: a => this.dateOnly(a.adherent.date_naissance)
      },
      {
        header: $localize`:@@person.age:Âge`,
        value: a => this.ageOnly(a.adherent.date_naissance)
      },
      {
        header: $localize`:@@person.gender:Sexe`,
        value: a => this.getSexeLabel(a.adherent.sexe)
      },
      {
        header: $localize`:@@group.active:Groupes actifs`,
        value: a => (a.adherent.groupesActifs ?? []).map(g => g.nom).join(', ')
      },
      {
        header: $localize`:@@address.full:Adresse`,
        value: a => [a.adherent.adresse?.Street, a.adherent.adresse?.PostCode, a.adherent.adresse?.City, a.adherent.adresse?.Country]
          .filter(Boolean)
          .join(' ')
      },
      {
        header: $localize`:@@contact.preferred:Contact préféré`,
        value: a => this.get_contact(a.adherent)
      },
      {
        header: $localize`:@@member.registered:Inscrit`,
        value: a => a.adherent.inscrit
      },
      { header: 'Représentant légal 1 - Nom', value: a => a.representantsLegaux?.[0]?.nom ?? '' },
      { header: 'Représentant légal 1 - Prénom', value: a => a.representantsLegaux?.[0]?.prenom ?? '' },
      { header: 'Représentant légal 1 - Email', value: a => a.representantsLegaux?.[0]?.email ?? '' },
      { header: 'Représentant légal 1 - Téléphone', value: a => a.representantsLegaux?.[0]?.telephone ?? '' },
      { header: 'Représentant légal 2 - Nom', value: a => a.representantsLegaux?.[1]?.nom ?? '' },
      { header: 'Représentant légal 2 - Prénom', value: a => a.representantsLegaux?.[1]?.prenom ?? '' },
      { header: 'Représentant légal 2 - Email', value: a => a.representantsLegaux?.[1]?.email ?? '' },
      { header: 'Représentant légal 2 - Téléphone', value: a => a.representantsLegaux?.[1]?.telephone ?? '' },
    ];

    this.excel.export('adherents', exportRows, columns);
  }

  async exportFfrs(): Promise<void> {
    if (!this.isAdmin || this.exportFfrsLoading) return;

    const filtered = this.getFilteredAdherent();
    const selected = new Set((this.vm.selectedIds ?? []).map(Number));
    const source = this.vm.multiSelectMode && selected.size
      ? filtered.filter((item) => selected.has(Number(item.id)))
      : filtered;
    const ids = source.map((item) => Number(item.id)).filter((id) => Number.isFinite(id) && id > 0);

    if (!ids.length) {
      window.alert($localize`:@@member.exportFfrsEmpty:Aucun adhérent à exporter vers la FFRS.`);
      return;
    }

    this.exportFfrsLoading = true;
    try {
      const result = await this.personneApi.exportFfrs(ids, this.vm.activeSaison?.id ?? null);
      const saison = (this.vm.activeSaison?.nom ?? 'saison')
        .toString()
        .trim()
        .replace(/[^a-zA-Z0-9_-]+/g, '-');

      this.excel.exportMatrix(
        `ffrs-preinscriptions-${saison}`,
        'Exemple',
        result.headers,
        result.rows,
      );

      if (result.warnings?.length) {
        console.warn('Export FFRS - données à compléter', result.warnings);
      }
      console.info('Export FFRS - dates de certificats médicaux détectées', result.medicalCertificateDates);
    } catch (error) {
      console.error('Export FFRS impossible', error);
      window.alert($localize`:@@member.exportFfrsError:Impossible de générer l’export FFRS.`);
    } finally {
      this.exportFfrsLoading = false;
    }
  }

  private dateOnly(value: Date | string | null | undefined): string {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (isNaN(date.getTime())) return '';
    return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
  }

  private ageOnly(value: Date | string | null | undefined): number | '' {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (isNaN(date.getTime())) return '';
    const today = new Date();
    let age = today.getFullYear() - date.getFullYear();
    const birthdayPassed = today.getMonth() > date.getMonth() ||
      (today.getMonth() === date.getMonth() && today.getDate() >= date.getDate());
    return birthdayPassed ? age : age - 1;
  }

  toggleSelection(id: number): void {
    this.store.toggleSelectedAdherent(id);
  }

  toggleMultiSelectMode(): void {
    if (this.editing) return;
    this.cancelInline();
    this.store.toggleMultiSelectMode();
  }

  async deleteSelection(): Promise<void> {
    const count = this.vm.selectedIds?.length ?? 0;
    if (!count) return;
    const confirmDelete = window.confirm(
      count === 1
        ? 'Voulez-vous supprimer l adhérent sélectionné ?'
        : `Voulez-vous supprimer les ${count} adhérents sélectionnés ?`
    );
    if (!confirmDelete) return;
    await this.store.deleteSelectedAdherents();
  }

  sort(type: 'nom' | 'date_naissance' | 'sexe'): void {
    const nextSens = this.vm.selectedSort === type && this.vm.selectedSortSens === 'ASC' ? 'DESC' : 'ASC';
    this.store.applySort(type, nextSens);
  }

  getInitiales(adherent: AdherentListItem_VM): string {
    const prenom = (adherent.prenom ?? '').trim();
    const nom = (adherent.nom ?? '').trim();
    const surnom = (adherent.surnom ?? '').trim();
    const first = prenom.charAt(0) || surnom.charAt(0) || '';
    const last = nom.charAt(0) || '';
    const value = `${first}${last}`.trim();
    return value || '?';
  }

  open(item: AdherentListItem_VM): void {
    if (!this.editing) this.openAdherent.emit(item.id);
  }

  clearFilters(): void {
    this.vm.filter.reset();
  }

  date_age(dateNaissance: Date | string | null | undefined): string {
    if (!dateNaissance) return '';
    const date = dateNaissance instanceof Date ? dateNaissance : new Date(dateNaissance);
    if (isNaN(date.getTime())) return '';
    const today = new Date();
    let age = today.getFullYear() - date.getFullYear();
    const hasHadBirthdayThisYear = today.getMonth() > date.getMonth() ||
      (today.getMonth() === date.getMonth() && today.getDate() >= date.getDate());
    if (!hasHadBirthdayThisYear) age--;
    const dd = String(date.getDate()).padStart(2, '0');
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const yyyy = date.getFullYear();
    return `${dd}/${mm}/${yyyy} (${age} ans)`;
  }

  get_contact(adherent: AdherentListItem_VM): string {
    const contacts = (adherent.contact ?? []).filter(c => String(c.Value ?? '').trim());
    if (!contacts.length) return '';
    const preferred = contacts.find((c: any) => c.Pref);
    if (preferred) return preferred.Value ?? '';
    const mail = contacts.find((c: any) => (c.Type ?? '').toString().toLowerCase().includes('mail'));
    if (mail) return mail.Value ?? '';
    return contacts[0]?.Value ?? '';
  }

  getSexeLabel(sexe: boolean | null | undefined): string {
    if (sexe === null || sexe === undefined) return '';
    return sexe ? 'H' : 'F';
  }

  getFilteredAdherent(): AdherentListItem_VM[] {
    const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const tokens = normalize(this.vm.filter.filter_nom ?? '').split(/\s+/).filter(Boolean);
    const dateApresTime = this.vm.filter.filter_date_naissance_apres ? dateInputValue(this.vm.filter.filter_date_naissance_apres) : null;
    const dateAvantTime = this.vm.filter.filter_date_naissance_avant ? dateInputValue(this.vm.filter.filter_date_naissance_avant) : null;
    return (this.vm.list ?? []).filter((adherent) => {
      const libelle = normalize([adherent.prenom ?? '', adherent.nom ?? '', adherent.surnom ?? ''].join(' '));
      const archive = adherent.archive ?? false;
      const inscrit = adherent.inscrit ?? true;
      const groupes = adherent.groupesActifs ?? [];
      const sexe = adherent.sexe;
      const dateNaissanceTime = dateInputValue(adherent.date_naissance);

      return (
        tokens.every(token => libelle.includes(token)) &&
        (this.vm.filter.filter_archive === null || archive === this.vm.filter.filter_archive) &&
        (this.vm.filter.filter_sexe === null || sexe === this.vm.filter.filter_sexe) &&
        (this.vm.filter.filter_inscrit === null || inscrit === this.vm.filter.filter_inscrit) &&
        (!this.vm.filter.filter_groupe || groupes.some((g: any) => g.nom === this.vm.filter.filter_groupe)) &&
        (!dateApresTime || (!!dateNaissanceTime && dateNaissanceTime >= dateApresTime)) &&
        (!dateAvantTime || (!!dateNaissanceTime && dateNaissanceTime <= dateAvantTime))
      );
    });
  }
}
