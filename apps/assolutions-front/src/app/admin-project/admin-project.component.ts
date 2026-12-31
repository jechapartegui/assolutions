import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { SaisonApiService } from '../../services/saison-api.service';
import {
  AdminProjectAccount,
  AdminProjectApiService,
  AdminProjectInfo,
  AdminProjectOverview,
  AdminProjectPerson,
  ProjectPaymentSettings,
  ProjectPaymentUpdate,
} from '../../services/admin-project-api.service';
import { AppStore } from '../app.store';
import { FrenchAddressSuggestion, isFrenchProjectLanguage, searchFrenchAddresses } from '../../services/french-address.service';
import { isFrenchCountry } from '@shared/lib/onboarding-plan';

type AdminProjectTab = 'PROJECT' | 'ACCOUNTS' | 'PEOPLE' | 'PAYMENT';
type ProjectContactType = 'EMAIL' | 'PHONE';

type ProjectContactDraft = {
  Type: ProjectContactType;
  Value: string;
  Pref: boolean;
  Diffusion: boolean;
};

type ProjectAddressDraft = {
  Street: string;
  PostCode: string;
  City: string;
  Country: string;
};

type ProjectDraft = {
  nom: string;
  login: string;
  public: boolean;
  date_debut: string;
  date_fin: string;
  activite: string;
  lang: string;
  couleur: string;
  contacts: ProjectContactDraft[];
  adresse: ProjectAddressDraft;
};

type AccountDraft = {
  login: string;
  actif: boolean;
  mail_actif: boolean;
};

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  selector: 'app-admin-project',
  templateUrl: './admin-project.component.html',
  styleUrls: ['./admin-project.component.css'],
})
export class AdminProjectComponent implements OnInit, OnDestroy {
  tab: AdminProjectTab = 'PROJECT';
  loading = false;
  saving = false;
  message = '';
  error = '';

  overview: AdminProjectOverview | null = null;
  accounts: AdminProjectAccount[] = [];
  people: AdminProjectPerson[] = [];
  saisons: any[] = [];

  payment:ProjectPaymentSettings|null=null;
  paymentDraft:ProjectPaymentUpdate={mode:'MANUEL',organizationSlug:'',clientId:'',clientSecret:''};
  paymentLoading=false;
  paymentSaving=false;
  paymentError='';
  paymentMessage='';
  projectDraft: ProjectDraft = this.emptyProjectDraft();
  addressSuggestions: FrenchAddressSuggestion[] = [];
  addressState: 'idle' | 'loading' | 'empty' | 'failed' = 'idle';
  private addressTimer?: ReturnType<typeof setTimeout>;
  private addressLookup?: AbortController;
  accountSearch = '';
  personSearch = '';
  editingAccountId: number | null = null;
  accountDraft: AccountDraft | null = null;

  superCode = '';
  elevationToken: string | null = null;
  elevationExpiresAt = 0;

  registrationSeasonByPerson: Record<number, number> = {};

  constructor(
    public readonly store: AppStore,
    private readonly api: AdminProjectApiService,
    private readonly saisonApi: SaisonApiService,
    private readonly router: Router,
    private readonly route: ActivatedRoute,
  ) {}

  async ngOnInit(): Promise<void> {
    if (!this.store.selectedProjectId?.()) {
      await this.router.navigate(['/menu-admin']);
      return;
    }
    if(this.route.snapshot.queryParamMap.get('tab')==='payment')this.tab='PAYMENT';
    await this.reload();
    if(this.tab==='PAYMENT')await this.loadPayment();
  }

  get project(): AdminProjectInfo | null {
    return this.overview?.project ?? null;
  }

  get activeSeasonId(): number {
    return Number(this.store.saison_active_reelle_id?.() ?? 0);
  }

  get isElevated(): boolean {
    return !!this.elevationToken && this.elevationExpiresAt > Date.now();
  }

  get filteredAccounts(): AdminProjectAccount[] {
    const q = this.normalizeSearch(this.accountSearch);
    if (!q) return this.accounts;
    return this.accounts.filter((account) => {
      const haystack = [
        account.login,
        ...(account.people ?? []).flatMap((person) => [
          person.first_name,
          person.last_name,
          person.nickname ?? '',
        ]),
        ...(account.projects ?? []).map((project) => project.nom),
      ].join(' ');
      return this.normalizeSearch(haystack).includes(q);
    });
  }

  get filteredPeople(): AdminProjectPerson[] {
    const q = this.normalizeSearch(this.personSearch);
    if (!q) return this.people;
    return this.people.filter((person) =>
      this.normalizeSearch(
        `${person.first_name} ${person.last_name} ${person.nickname ?? ''} ${person.login}`,
      ).includes(q),
    );
  }

  async reload(): Promise<void> {
    this.clearProjectAddressLookup();
    this.loading = true;
    this.clearFeedback();
    try {
      const [overview, accounts, people, saisons] = await Promise.all([
        this.api.overview(),
        this.api.accounts(),
        this.api.people(),
        this.saisonApi.list(),
      ]);
      this.overview = overview;
      this.accounts = accounts ?? [];
      this.people = people ?? [];
      this.saisons = [...(saisons ?? [])].sort((a: any, b: any) =>
        String(b?.nom ?? '').localeCompare(String(a?.nom ?? '')),
      );
      this.projectDraft = this.toProjectDraft(overview.project);
      this.initializeRegistrationSeasons();
    } catch (error: any) {
      this.error = this.errorMessage(error, 'Chargement de l’administration projet impossible.');
    } finally {
      this.loading = false;
    }
  }

  setTab(tab: AdminProjectTab): void {
    if(this.paymentSaving)return;
    this.clearProjectAddressLookup();
    this.paymentDraft.clientSecret='';
    this.tab = tab;
    this.clearFeedback();
    if(tab==='PAYMENT')void this.loadPayment();
  }

  private setPayment(value:ProjectPaymentSettings):void {
    this.payment=value;
    this.paymentDraft={mode:value.mode,organizationSlug:value.organizationSlug,clientId:value.clientId,clientSecret:''};
  }
  async loadPayment():Promise<void>{
    if(this.paymentLoading||this.paymentSaving)return;
    this.paymentLoading=true;this.paymentError='';this.paymentMessage='';
    try{this.setPayment(await this.api.payment());}
    catch(error:any){this.paymentError=this.errorMessage(error,'Chargement du paramétrage des paiements impossible.');}
    finally{this.paymentLoading=false;}
  }
  get canSavePayment():boolean{
    if(!this.payment||this.paymentSaving||this.paymentLoading)return false;
    if(this.paymentDraft.mode==='MANUEL')return true;
    return !!this.paymentDraft.organizationSlug?.trim() && !!this.paymentDraft.clientId?.trim() &&
      (!!this.paymentDraft.clientSecret?.trim() || (this.payment.secretConfigured && this.payment.clientId===this.paymentDraft.clientId?.trim()));
  }
  async savePayment():Promise<void>{
    if(!this.canSavePayment)return;
    if(this.paymentDraft.mode==='MANUEL' && this.payment?.mode==='HELLOASSO' &&
      !confirm('Désactiver les nouveaux paiements HelloAsso ? Les paiements en cours resteront vérifiables.'))return;
    this.paymentSaving=true;this.paymentError='';this.paymentMessage='';
    const dto:ProjectPaymentUpdate=this.paymentDraft.mode==='MANUEL'?{mode:'MANUEL'}:{
      mode:'HELLOASSO',organizationSlug:this.paymentDraft.organizationSlug?.trim(),clientId:this.paymentDraft.clientId?.trim(),
      ...(this.paymentDraft.clientSecret?.trim()?{clientSecret:this.paymentDraft.clientSecret.trim()}:{}),
    };
    try{
      this.setPayment(await this.api.savePayment(dto));
      this.paymentMessage=$localize`:@@project.payment.saved:Paramétrage des paiements enregistré.`;
    }catch(error:any){
      this.paymentError=this.errorMessage(error,'Impossible d’enregistrer la configuration HelloAsso.');
    }finally{this.paymentDraft.clientSecret='';this.paymentSaving=false;}
  }

  get canLookupProjectAddress(): boolean {
    const country = this.projectDraft.adresse.Country.trim();
    return isFrenchProjectLanguage(this.projectDraft.lang) && (!country || isFrenchCountry(country));
  }

  clearProjectAddressLookup(): void {
    clearTimeout(this.addressTimer);
    const lookup = this.addressLookup;
    this.addressLookup = undefined;
    lookup?.abort();
    this.addressSuggestions = [];
    this.addressState = 'idle';
  }

  searchProjectAddress(value: string): void {
    this.projectDraft.adresse.Street = value;
    this.clearProjectAddressLookup();
    if (!this.canLookupProjectAddress || this.loading || this.saving || value.trim().length < 4) return;
    this.addressState = 'loading';
    this.addressTimer = setTimeout(async () => {
      const controller = new AbortController();
      this.addressLookup = controller;
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const results = await searchFrenchAddresses(value, controller.signal);
        if (this.addressLookup !== controller || controller.signal.aborted) return;
        this.addressSuggestions = results;
        this.addressState = results.length ? 'idle' : 'empty';
      } catch {
        if (this.addressLookup === controller) this.addressState = 'failed';
      } finally {
        clearTimeout(timeout);
        if (this.addressLookup === controller) {
          this.addressLookup = undefined;
          if (this.addressState === 'loading') this.addressState = 'failed';
        }
      }
    }, 350);
  }

  chooseProjectAddress(item: FrenchAddressSuggestion): void {
    if (!this.canLookupProjectAddress || this.saving) return;
    this.projectDraft.adresse = { Street: item.street, PostCode: item.postCode, City: item.city, Country: 'France' };
    this.clearProjectAddressLookup();
  }

  ngOnDestroy(): void { this.clearProjectAddressLookup(); }

  addProjectContact(type: ProjectContactType): void {
    this.projectDraft.contacts.push({
      Type: type,
      Value: '',
      Pref: this.projectDraft.contacts.length === 0,
      Diffusion: type === 'EMAIL',
    });
  }

  removeProjectContact(index: number): void {
    const removedPreferred = !!this.projectDraft.contacts[index]?.Pref;
    this.projectDraft.contacts.splice(index, 1);
    if (removedPreferred && this.projectDraft.contacts.length) {
      this.projectDraft.contacts[0].Pref = true;
    }
  }

  setPreferredProjectContact(index: number): void {
    this.projectDraft.contacts.forEach((contact, currentIndex) => {
      contact.Pref = currentIndex === index;
    });
  }

  onProjectContactTypeChange(contact: ProjectContactDraft, type: ProjectContactType): void {
    contact.Type = type;
    if (type === 'PHONE') contact.Diffusion = false;
  }

  trackByIndex(index: number): number {
    return index;
  }

  async saveProject(): Promise<void> {
    this.clearProjectAddressLookup();
    this.saving = true;
    this.clearFeedback();
    try {
      const contacts = this.projectDraft.contacts
        .map((contact) => ({
          Type: contact.Type,
          Value: String(contact.Value ?? '').trim(),
          Pref: !!contact.Pref,
          Diffusion: contact.Type === 'EMAIL' && !!contact.Diffusion,
        }))
        .filter((contact) => !!contact.Value);

      const preferred = contacts.find((contact) => contact.Pref) ?? contacts[0] ?? null;
      if (contacts.length && !contacts.some((contact) => contact.Pref)) contacts[0].Pref = true;

      const preferredEmail = contacts.find((contact) => contact.Type === 'EMAIL' && contact.Pref)
        ?? contacts.find((contact) => contact.Type === 'EMAIL')
        ?? null;
      const preferredPhone = contacts.find((contact) => contact.Type === 'PHONE' && contact.Pref)
        ?? contacts.find((contact) => contact.Type === 'PHONE')
        ?? null;

      // On conserve les clés simples Email/Phone pour compatibilité avec les
      // anciennes lectures du JSON project.contact, et la liste complète pour
      // disposer du même fonctionnement que la fiche Personne.
      const contact = contacts.length
        ? {
            Email: preferredEmail?.Value ?? null,
            Phone: preferredPhone?.Value ?? null,
            PreferredType: preferred?.Type ?? null,
            contacts,
          }
        : null;

      const addressValues = this.projectDraft.adresse;
      const adresse = [
        addressValues.Street,
        addressValues.PostCode,
        addressValues.City,
        addressValues.Country,
      ].some((value) => String(value ?? '').trim())
        ? {
            Street: String(addressValues.Street ?? '').trim(),
            PostCode: String(addressValues.PostCode ?? '').trim(),
            City: String(addressValues.City ?? '').trim(),
            Country: String(addressValues.Country ?? '').trim(),
          }
        : null;

      const project = await this.api.updateProject({
        nom: this.projectDraft.nom.trim(),
        login: this.projectDraft.login.trim() || null,
        public: this.projectDraft.public,
        date_debut: this.projectDraft.date_debut || null,
        date_fin: this.projectDraft.date_fin || null,
        activite: this.projectDraft.activite.trim() || null,
        lang: this.projectDraft.lang.trim() || null,
        couleur: this.projectDraft.couleur.trim() || null,
        contact,
        adresse,
      });
      if (this.overview) this.overview = { ...this.overview, project };
      this.projectDraft = this.toProjectDraft(project);
      this.message = 'Informations du projet enregistrées.';
    } catch (error: any) {
      this.error = this.errorMessage(error, 'Enregistrement du projet impossible.');
    } finally {
      this.saving = false;
    }
  }

  async unlockSuperAdmin(): Promise<void> {
    this.clearFeedback();
    if (!this.superCode.trim()) {
      this.error = 'Saisis le code Super Admin.';
      return;
    }
    try {
      const elevation = await this.api.elevate(this.superCode);
      this.elevationToken = elevation.token;
      this.elevationExpiresAt = elevation.expiresAt;
      this.superCode = '';
      this.message = 'Mode Super Admin activé temporairement.';
    } catch (error: any) {
      this.elevationToken = null;
      this.elevationExpiresAt = 0;
      this.error = this.errorMessage(error, 'Code Super Admin incorrect.');
    }
  }

  lockSuperAdmin(): void {
    this.elevationToken = null;
    this.elevationExpiresAt = 0;
    this.superCode = '';
    this.message = 'Mode Super Admin désactivé.';
  }

  canManageAccount(account: AdminProjectAccount): boolean {
    return Number(account.project_count ?? 0) <= 1 || this.isElevated;
  }

  beginAccountEdit(account: AdminProjectAccount): void {
    if (!this.canManageAccount(account)) return;
    this.editingAccountId = account.id;
    this.accountDraft = {
      login: account.login,
      actif: !!account.actif,
      mail_actif: !!account.mail_actif,
    };
    this.clearFeedback();
  }

  cancelAccountEdit(): void {
    this.editingAccountId = null;
    this.accountDraft = null;
  }

  async saveAccount(account: AdminProjectAccount): Promise<void> {
    if (!this.accountDraft || this.editingAccountId !== account.id) return;
    this.saving = true;
    this.clearFeedback();
    try {
      const updated = await this.api.updateAccount(account.id, {
        ...this.accountDraft,
        elevation_token: this.isElevated ? this.elevationToken : null,
      });
      this.accounts = this.accounts.map((item) =>
        item.id === account.id ? { ...item, ...updated } : item,
      );
      this.people = this.people.map((person) =>
        person.compte === account.id
          ? {
              ...person,
              login: updated.login,
              compte_actif: updated.actif,
              mail_actif: updated.mail_actif,
            }
          : person,
      );
      this.cancelAccountEdit();
      this.message = 'Compte mis à jour.';
    } catch (error: any) {
      this.error = this.errorMessage(error, 'Modification du compte impossible.');
    } finally {
      this.saving = false;
    }
  }

  // Fix 98 - RGPD / droit à l'effacement
  async anonymizeAccount(account: AdminProjectAccount): Promise<void> {
    if (!this.canManageAccount(account)) return;
    const people = (account.people ?? []).map((p) => this.displayPersonName(p)).join(', ');
    const target = people || account.login;
    const confirmation = window.prompt(
      `ANONYMISATION IRRÉVERSIBLE\n\nCompte : ${account.login}\nPersonne(s) : ${target}\n\nLes coordonnées, champs complémentaires et documents personnels seront supprimés. Le compte sera désactivé et l'identité remplacée par des valeurs anonymes. Les données historiques strictement nécessaires restent rattachées à un identifiant technique.\n\nTape ANONYMISER pour confirmer.`,
    );
    if (confirmation !== 'ANONYMISER') return;

    this.saving = true;
    this.clearFeedback();
    try {
      const result = await this.api.anonymizeAccount(
        account.id,
        this.isElevated ? this.elevationToken : null,
      );
      await this.reload();
      this.tab = 'ACCOUNTS';
      this.message = `Compte anonymisé (Fix 98) : ${result.anonymizedPeople} personne(s) traitée(s).`;
    } catch (error: any) {
      this.error = this.errorMessage(error, 'Anonymisation impossible.');
    } finally {
      this.saving = false;
    }
  }

  async resetPassword(account: AdminProjectAccount): Promise<void> {
    if (!this.canManageAccount(account)) return;
    if (!window.confirm(`Envoyer un lien de réinitialisation à ${account.login} ?`)) return;
    this.clearFeedback();
    try {
      await this.api.resetPassword(
        account.id,
        this.isElevated ? this.elevationToken : null,
      );
      this.message = `Mail de réinitialisation envoyé à ${account.login}.`;
    } catch (error: any) {
      this.error = this.errorMessage(error, 'Réinitialisation impossible.');
    }
  }

  async openPerson(person: { id: number }): Promise<void> {
    const seasonId = this.activeSeasonId || Number(this.saisons[0]?.id ?? 0);
    await this.router.navigate(['/adherent'], {
      queryParams: {
        id: person.id,
        context: 'PROJET',
        saisonId: seasonId || null,
        returnUrl: '/admin-projet',
      },
    });
  }

  async startRegistration(person: AdminProjectPerson): Promise<void> {
    if (person.archive) return;
    const seasonId = Number(this.registrationSeasonByPerson[person.id] ?? this.activeSeasonId);
    if (!seasonId || this.isRegistered(person, seasonId)) return;

    this.store.setConsultationSaison(
      seasonId === this.activeSeasonId ? null : seasonId,
    );
    await this.router.navigate(['/souscription'], {
      queryParams: { adminPersonId: person.id },
    });
  }

  onRegistrationSeasonChange(personId: number, value: string | number): void {
    const seasonId = Number(value);
    if (Number.isInteger(seasonId) && seasonId > 0) {
      this.registrationSeasonByPerson[personId] = seasonId;
    }
  }

  isRegistered(person: AdminProjectPerson, seasonId?: number): boolean {
    const target = Number(seasonId ?? this.registrationSeasonByPerson[person.id] ?? 0);
    return !!person.saisons?.some(
      (season) => Number(season.id) === target && season.active !== false,
    );
  }

  seasonLabel(season: any): string {
    const label = season?.nom ?? `Saison #${season?.id}`;
    return Number(season?.id) === this.activeSeasonId ? `${label} — active` : label;
  }

  displayPersonName(person: { first_name: string; last_name: string; nickname?: string | null }): string {
    const full = `${person.first_name ?? ''} ${person.last_name ?? ''}`.trim();
    return person.nickname ? `${full} (${person.nickname})` : full;
  }

  projectNames(account: AdminProjectAccount): string {
    return (account.projects ?? []).map((project) => project.nom).join(' · ');
  }

  trackById(_: number, item: { id: number }): number {
    return item.id;
  }

  private initializeRegistrationSeasons(): void {
    const fallback = this.activeSeasonId || Number(this.saisons[0]?.id ?? 0);
    const next: Record<number, number> = {};
    for (const person of this.people) next[person.id] = fallback;
    this.registrationSeasonByPerson = next;
  }

  private toProjectDraft(project: AdminProjectInfo): ProjectDraft {
    return {
      nom: project?.nom ?? '',
      login: project?.login ?? '',
      public: !!project?.public,
      date_debut: this.toDateInput(project?.date_debut),
      date_fin: this.toDateInput(project?.date_fin),
      activite: project?.activite ?? '',
      lang: project?.lang ?? 'fr',
      couleur: project?.couleur ?? '',
      contacts: this.normalizeProjectContacts(project?.contact),
      adresse: this.normalizeProjectAddress(project?.adresse),
    };
  }

  private emptyProjectDraft(): ProjectDraft {
    return {
      nom: '',
      login: '',
      public: false,
      date_debut: '',
      date_fin: '',
      activite: '',
      lang: 'fr',
      couleur: '',
      contacts: [],
      adresse: { Street: '', PostCode: '', City: '', Country: 'France' },
    };
  }

  private normalizeProjectContacts(value: any): ProjectContactDraft[] {
    const candidates = Array.isArray(value)
      ? value
      : Array.isArray(value?.contacts)
        ? value.contacts
        : Array.isArray(value?.Items)
          ? value.Items
          : [];

    const contacts: ProjectContactDraft[] = candidates
      .map((raw: any) => {
        const type = String(raw?.Type ?? raw?.type ?? '').toUpperCase();
        if (type !== 'EMAIL' && type !== 'PHONE') return null;
        return {
          Type: type as ProjectContactType,
          Value: String(raw?.Value ?? raw?.value ?? ''),
          Pref: !!(raw?.Pref ?? raw?.pref),
          Diffusion: type === 'EMAIL' && !!(raw?.Diffusion ?? raw?.diffusion ?? true),
        };
      })
      .filter((item: ProjectContactDraft | null): item is ProjectContactDraft => !!item);

    if (!contacts.length && value && typeof value === 'object') {
      const email = value.Email ?? value.email ?? value.EMAIL ?? null;
      const phone = value.Phone ?? value.phone ?? value.PHONE ?? value.Telephone ?? value.telephone ?? null;
      if (email) contacts.push({ Type: 'EMAIL', Value: String(email), Pref: true, Diffusion: true });
      if (phone) contacts.push({ Type: 'PHONE', Value: String(phone), Pref: !email, Diffusion: false });
    }

    if (contacts.length && !contacts.some((contact) => contact.Pref)) contacts[0].Pref = true;
    return contacts;
  }

  private normalizeProjectAddress(value: any): ProjectAddressDraft {
    const source = value && typeof value === 'object' ? value : {};
    return {
      Street: String(source.Street ?? source.street ?? source.Address ?? source.address ?? ''),
      PostCode: String(source.PostCode ?? source.postCode ?? source.postcode ?? source.zip ?? ''),
      City: String(source.City ?? source.city ?? source.ville ?? ''),
      Country: String(source.Country ?? source.country ?? source.pays ?? 'France'),
    };
  }

  private toDateInput(value: string | null | undefined): string {
    return value ? String(value).slice(0, 10) : '';
  }

  private normalizeSearch(value: string): string {
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  private errorMessage(error: any, fallback: string): string {
    const raw = String(error?.message ?? '').trim();
    if (raw === 'ADMIN_PROJECT_SUPER_CODE_NOT_CONFIGURED') {
      return 'Code Super Admin non chargé côté serveur. Vérifie ADMIN_PROJECT_SUPER_CODE dans .env.local (12 caractères minimum), puis redémarre le back.';
    }
    if (raw === 'SUPER_ADMIN_CODE_INVALID') return 'Code Super Admin incorrect.';
    if (raw === 'SUPER_ADMIN_CODE_TEMPORARILY_LOCKED') {
      return 'Trop de tentatives : accès Super Admin verrouillé temporairement.';
    }
    if (raw === 'SUPER_ADMIN_ELEVATION_REQUIRED') {
      return 'Ce compte est partagé : déverrouille le mode Super Admin avant cette opération.';
    }
    return raw || fallback;
  }

  private clearFeedback(): void {
    this.message = '';
    this.error = '';
  }
}
