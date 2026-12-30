import { Component, EventEmitter, Input, Output } from '@angular/core';
import { Groupe } from '@shared/index';

/** Controlled group selection. The caller owns persistence and business rules. */
@Component({
  selector: 'app-group-picker',
  templateUrl: './group-picker.component.html',
  styleUrls: ['./group-picker.component.css', '../../../action-buttons.css'],
  standalone: false,
})
export class GroupPickerComponent {
  @Input() groups: Groupe[] = [];
  @Input() options: Groupe[] = [];
  @Input() disabled = false;
  @Output() groupsChange = new EventEmitter<Groupe[]>();

  selectedId: number | null = null;

  get selectedGroups(): Groupe[] {
    return [...new Map((this.groups ?? []).map(g => [Number(g.id), g])).values()];
  }

  get availableGroups(): Groupe[] {
    const ids = new Set(this.selectedGroups.map(g => Number(g.id)));
    return (this.options ?? []).filter(g => !ids.has(Number(g.id)));
  }

  get canAdd(): boolean {
    return !this.disabled && this.availableGroups.some(g => Number(g.id) === Number(this.selectedId));
  }

  add(): void {
    if (!this.canAdd) return;
    const group = this.availableGroups.find(g => Number(g.id) === Number(this.selectedId));
    if (!group) return;
    this.groupsChange.emit([...this.selectedGroups, { ...group }]);
    this.selectedId = null;
  }

  remove(id: number): void {
    if (this.disabled) return;
    this.groupsChange.emit(this.selectedGroups.filter(g => Number(g.id) !== Number(id)));
  }
}
