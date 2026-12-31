import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DATA_ES_PAGE_SIZE, DATA_ES_SOURCE, DataEsEquipment, DataEsPage, groupDataEsResults, searchDataEs } from '@shared/lib/data-es';

@Component({
  selector: 'app-data-es-picker',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './data-es-picker.component.html',
  styleUrls: ['../../../action-buttons.css', './data-es-picker.component.css'],
})
export class DataEsPickerComponent implements OnChanges, OnDestroy {
  @Input() selected: DataEsEquipment | null = null;
  @Input() selectedId: string | null = null;
  @Input() initialCommune = '';
  @Input() preferredName = '';
  @Input() readOnly = false;
  @Input() refreshable = false;
  @Input() busy = false;
  @Input() unavailableIds: string[] = [];
  @Output() equipmentSelected = new EventEmitter<DataEsEquipment>();
  @Output() unlink = new EventEmitter<void>();
  @Output() refreshRequested = new EventEmitter<void>();

  readonly source = DATA_ES_SOURCE;
  readonly pageSize = DATA_ES_PAGE_SIZE;
  searchOpen = false;
  query = '';
  commune = '';
  page: DataEsPage | null = null;
  loading = false;
  error = '';
  private controller?: AbortController;
  private readonly cache = new Map<string, { expires: number; page: DataEsPage }>();

  get groups() { return groupDataEsResults(this.page?.items ?? [], this.query, this.preferredName); }
  trackGroup = (_: number, group: {id: string}) => group.id;
  trackEquipment = (_: number, item: DataEsEquipment) => item.equipment_id;
  get canSearch(): boolean { return this.query.trim().length >= 3 || this.commune.trim().length >= 3; }
  get sourceLink(): string {
    return this.selectedId ? this.source + 'view/?refine=' + encodeURIComponent('equip_numero:' + this.selectedId) : this.source;
  }
  get mapLink(): string {
    const coords = this.selected?.coordinates;
    return coords ? 'https://www.openstreetmap.org/?mlat=' + coords.lat + '&mlon=' + coords.lon + '#map=18/' + coords.lat + '/' + coords.lon : '';
  }
  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['readOnly'] && this.readOnly) || (changes['busy'] && this.busy)) this.close();
  }
  toggle(): void {
    if (this.searchOpen) { this.close(); return; }
    this.searchOpen = true;
    if (!this.commune.trim()) this.commune = this.initialCommune;
  }
  close(): void {
    this.resetResults();
    this.searchOpen = false;
  }
  resetResults(): void {
    this.controller?.abort();
    this.controller = undefined;
    this.loading = false;
    this.page = null;
    this.error = '';
  }
  async search(offset = 0): Promise<void> {
    if (!this.canSearch || this.busy || this.readOnly) return;
    this.controller?.abort();
    this.error = '';
    this.page = null;
    const key = JSON.stringify([this.query.trim(), this.commune.trim(), offset]);
    const cached = this.cache.get(key);
    if (cached && cached.expires > Date.now()) {
      this.page = cached.page; this.loading = false; this.controller = undefined; return;
    }
    const controller = new AbortController();
    this.controller = controller;
    this.loading = true;
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const result = await searchDataEs(this.query, this.commune, offset, controller.signal);
      if (this.controller !== controller || controller.signal.aborted) return;
      this.page = result;
      if (this.cache.size >= 24) {
        const first = this.cache.keys().next().value;
        if (first !== undefined) this.cache.delete(first);
      }
      this.cache.set(key, {expires:Date.now()+120000,page:result});
    } catch {
      if (this.controller === controller) this.error = $localize`:@@dataes149.unavailable:Le référentiel ne répond pas. Réessayez ou saisissez le lieu manuellement.`;
    } finally {
      clearTimeout(timer);
      if (this.controller === controller) { this.loading = false; this.controller = undefined; }
    }
  }
  alreadyAdded(item: DataEsEquipment): boolean { return this.unavailableIds.includes(item.equipment_id); }
  choose(item: DataEsEquipment): void {
    if (this.busy || this.readOnly || this.alreadyAdded(item)) return;
    this.equipmentSelected.emit(item);
    this.close();
  }
  ngOnDestroy(): void { this.resetResults(); }
}
