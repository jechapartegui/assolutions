import { ElementRef, inject } from '@angular/core';
import { revealFormFeedback } from '../../services/form-feedback';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ErrorService } from '../../services/error.service';
import { AppStore } from '../app.store';
import { GroupeStore } from '../../store/groupe.store';
import { AdherentListItem_VM } from '../../vm/adherent-page.vm';
import { Groupe } from '@shared/index';

@Component({
  standalone: false,
  selector: 'app-groupe',
  templateUrl: './groupe.component.html',
  styleUrls: ['../../record-form.css', '../../list-ui.css', './groupe.component.css', '../../action-buttons.css'],
})
export class GroupeComponent implements OnInit {
  private readonly feedbackHost = inject<ElementRef<HTMLElement>>(ElementRef);
  private revealError(): void { revealFormFeedback(this.feedbackHost.nativeElement); }
  formError = '';
  constructor(
    public readonly groupeStore: GroupeStore,
    private readonly router: Router,
    private readonly route: ActivatedRoute,
    public readonly store: AppStore,
  ) {}

  get vm() {
    return this.groupeStore.vm();
  }

  groupSearch = '';
  get filteredGroups(): Groupe[] {
    const normalize = (s: string) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const tokens = normalize(this.groupSearch).trim().split(/\s+/).filter(Boolean);
    return this.vm.groupes.filter(g => tokens.every(t => normalize(g.nom).includes(t)));
  }

  get saisonId(): number {
    return Number(
      this.store.saison_consultation_id() ?? this.store.saison_active_id(),
    );
  }

  async ngOnInit(): Promise<void> {
    const errorService = ErrorService.instance;

    if (!this.store.isLoggedIn()) {
      const error = errorService.CreateError(
        $localize`Charger les groupes`,
        $localize`Accès impossible, vous n'êtes pas connecté`,
      );
      errorService.emitChange(error);
      this.router.navigate(['/login']);
      return;
    }

    try {
      await this.groupeStore.init(this.saisonId);
      if (this.store.isAdmin() && this.saisonId && this.route.snapshot.queryParamMap.get('retour') === '/menu-admin' && this.route.snapshot.queryParamMap.get('creation') === '1' && !this.vm.groupes.length) this.groupeStore.startCreate();
    } catch (e) {
      errorService.emitChange(
        errorService.CreateError($localize`Chargement des groupes`, e),
      );
    }
  }

  selectedGroupe(): Groupe | null {
    return this.groupeStore.selectedGroupe();
  }

  displayedGroupe(): Groupe | null {
    return this.vm.editGroupe ? null : this.groupeStore.selectedGroupe();
  }

  membersOfSelectedGroupe(): AdherentListItem_VM[] {
    return this.groupeStore.membersOfSelectedGroupe();
  }

  availableAdherentsForSelectedGroupe(): AdherentListItem_VM[] {
    return this.groupeStore.availableAdherentsForSelectedGroupe();
  }

  countMembers(groupeId: number): number {
    return this.groupeStore.countMembers(groupeId);
  }

  countMembersLabel(groupe: Groupe): string {
    const count = this.countMembers(groupe.id);
    return groupe.limit_nb != null ? `${count} / ${groupe.limit_nb}` : `${count}`;
  }

  isCapacityReached(groupe: Groupe): boolean {
    return (
      groupe.limit_nb != null &&
      this.countMembers(groupe.id) >= groupe.limit_nb
    );
  }

  hasEligibilityCriteria(groupe: Groupe): boolean {
    return (
      groupe.age_min != null ||
      groupe.age_max != null ||
      groupe.naissance_avant != null ||
      groupe.naissance_apres != null ||
      groupe.limit_nb != null
    );
  }

  getAgeCriteriaLabel(groupe: Groupe): string | null {
    const min = groupe.age_min;
    const max = groupe.age_max;

    if (min == null && max == null) return null;
    if (min != null && max != null) {
      return $localize`:@@group.age.range:Âge : de ${min}:MIN: à ${max}:MAX: ans`;
    }
    if (min != null) {
      return $localize`:@@group.age.minimum:Âge : ${min}:MIN: ans minimum`;
    }
    return $localize`:@@group.age.maximum:Âge : ${max}:MAX: ans maximum`;
  }

  getBirthYearCriteriaLabel(groupe: Groupe): string | null {
    const min = groupe.naissance_avant;
    const max = groupe.naissance_apres;

    if (min == null && max == null) return null;
    if (min != null && max != null) {
      return $localize`:@@group.birthYear.range:Année de naissance : de ${min}:MIN: à ${max}:MAX:`;
    }
    if (min != null) {
      return $localize`:@@group.birthYear.minimum:Année de naissance : ${min}:MIN: minimum`;
    }
    return $localize`:@@group.birthYear.maximum:Année de naissance : ${max}:MAX: maximum`;
  }

  getInitiales(adherent: AdherentListItem_VM): string {
    const prenom = (adherent.prenom ?? '').trim();
    const nom = (adherent.nom ?? '').trim();
    const surnom = (adherent.surnom ?? '').trim();
    return (
      `${prenom.charAt(0) || surnom.charAt(0) || ''}${nom.charAt(0) || ''}`.trim() ||
      '?'
    );
  }

  async saveGroupe(): Promise<void> {
    if (this.vm.loading) return;
    this.formError = '';
    const errorService = ErrorService.instance;
    try {
      await this.groupeStore.saveEdit();
      errorService.emitChange(
        errorService.OKMessage($localize`Sauvegarde du groupe`),
      );
    } catch (e) {
      this.formError = errorService.getMessage(e); this.revealError();
    }
  }

  async deleteGroupe(groupe: Groupe): Promise<void> {
    const count = this.countMembers(groupe.id);
    const confirmDelete = window.confirm(
      count > 0
        ? $localize`Ce groupe contient ${count} adhérent(s). Supprimer le groupe et ses liens ?`
        : $localize`Supprimer ce groupe ?`,
    );
    if (!confirmDelete) return;

    const errorService = ErrorService.instance;
    try {
      await this.groupeStore.deleteGroupe(groupe);
      errorService.emitChange(
        errorService.OKMessage($localize`Suppression du groupe`),
      );
    } catch (e) {
      errorService.emitChange(
        errorService.CreateError($localize`Suppression du groupe`, e),
      );
    }
  }

  async addAdherent(): Promise<void> {
    const errorService = ErrorService.instance;
    try {
      await this.groupeStore.addSelectedAdherentToSelectedGroupe();
      errorService.emitChange(
        errorService.OKMessage($localize`Ajout de l’adhérent au groupe`),
      );
    } catch (e) {
      errorService.emitChange(
        errorService.CreateError(
          $localize`Ajout de l’adhérent au groupe`,
          e,
        ),
      );
    }
  }

  async removeAdherent(adherent: AdherentListItem_VM): Promise<void> {
    const groupe = this.selectedGroupe();
    if (!groupe) return;

    const confirmDelete = window.confirm(
      $localize`Retirer ${adherent.libelle} du groupe ${groupe.nom} ?`,
    );
    if (!confirmDelete) return;

    const errorService = ErrorService.instance;
    try {
      await this.groupeStore.removeAdherentFromSelectedGroupe(adherent);
      errorService.emitChange(
        errorService.OKMessage($localize`Retrait de l’adhérent du groupe`),
      );
    } catch (e) {
      errorService.emitChange(
        errorService.CreateError(
          $localize`Retirer l’adhérent du groupe`,
          e,
        ),
      );
    }
  }
}
