import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { OnboardingApiService, OnboardingStatus } from '../../services/onboarding-api.service';
import { LieuApiService } from '../../services/lieu-api.service';
import { SaisonApiService } from '../../services/saison-api.service';
import { GroupesApiService } from '../../services/groupes-api.service';
import { AuthApiService } from '../../services/auth-api.service';
import { AppStore } from '../app.store';
import { Saison } from '@shared/lib/saison.interface';

@Component({
  selector: 'app-onboarding',
  templateUrl: './onboarding.component.html',
  styleUrls: ['./onboarding.component.css'],
  standalone: false,
})
export class OnboardingComponent implements OnInit {
  status: OnboardingStatus | null = null;
  loading = true;
  saving = false;
  error = '';
  activeSeason: Saison | null = null;
  lieuNom = '';
  street = '';
  postcode = '';
  city = '';
  saisonNom = '';
  start = '';
  end = '';
  groupeNom = '';
  profFirstName = '';
  profLastName = '';
  profEmail = '';
  profSuccess = '';

  constructor(
    private readonly api: OnboardingApiService,
    private readonly router: Router,
    private readonly lieux: LieuApiService,
    private readonly saisons: SaisonApiService,
    private readonly groupes: GroupesApiService,
    private readonly auth: AuthApiService,
    private readonly store: AppStore,
  ) {
    const now = new Date();
    const year = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
    this.saisonNom = year + '-' + (year + 1);
    this.start = year + '-09-01';
    this.end = (year + 1) + '-08-31';
  }

  ngOnInit(): void { void this.load(); }

  get percent(): number {
    return this.status?.required_total ? Math.round(this.status.required_done / this.status.required_total * 100) : 0;
  }

  get step(): 'project' | 'lieu' | 'saison' | 'groupe' | 'equipe' {
    const s = this.status?.steps;
    if (!s?.project) return 'project';
    if (!s.lieu) return 'lieu';
    if (!s.saison) return 'saison';
    if (!s.groupe) return 'groupe';
    return 'equipe';
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      const [status, saisons] = await Promise.all([this.api.status(), this.saisons.list()]);
      this.status = status;
      this.activeSeason = saisons.find(s => s.active) ?? null;
    } catch (error: any) {
      this.error = error?.message ?? 'Impossible de charger la configuration.';
    } finally {
      this.loading = false;
    }
  }

  async saveStep(): Promise<void> {
    if (!this.status || this.loading || this.saving) return;
    this.saving = true;
    this.error = '';
    try {
      if (this.step === 'lieu') {
        if (!this.lieuNom.trim() || !this.city.trim()) throw new Error('Renseignez le nom et la ville du lieu.');
        await this.lieux.create({
          nom: this.lieuNom.trim(), public: false,
          adresse: JSON.stringify({ Street: this.street.trim(), PostCode: this.postcode.trim(), City: this.city.trim(), Country: '' }),
        });
      } else if (this.step === 'saison') {
        if (!this.saisonNom.trim() || !this.start || !this.end || this.end < this.start) throw new Error('Vérifiez le nom et les dates de la saison.');
        await this.saisons.create({ nom: this.saisonNom.trim(), date_debut: this.start, date_fin: this.end, active: true, inscriptions_ouvertes: false });
      } else if (this.step === 'groupe') {
        if (!this.activeSeason?.id || !this.groupeNom.trim()) throw new Error('Une saison active et un nom de groupe sont nécessaires.');
        await this.groupes.create({ nom: this.groupeNom.trim(), saison_id: this.activeSeason.id, visible: true });
      } else { return; }
      await this.load();
      if (this.activeSeason) {
        const me = await this.auth.me();
        this.store.setProjects(me.projects);
        this.store.setConsultationSaison(null);
      }
    } catch (error: any) {
      this.error = error?.message ?? 'Impossible d’enregistrer cette étape.';
    } finally {
      this.saving = false;
    }
  }

  async inviteProfessor(): Promise<void> {
    if (!this.status?.complete || this.saving || this.loading) return;
    this.saving = true;
    this.error = '';
    this.profSuccess = '';
    try {
      if (!this.profFirstName.trim() || !this.profLastName.trim() || !this.profEmail.trim()) throw new Error('Renseignez le prénom, le nom et l’adresse email.');
      await this.api.inviteProfessor({ first_name: this.profFirstName.trim(), last_name: this.profLastName.trim(), email: this.profEmail.trim().toLowerCase() });
      this.profSuccess = 'Encadrant créé. Il devra activer son compte par email. Vous pouvez en ajouter un autre.';
      this.profFirstName = '';
      this.profLastName = '';
      this.profEmail = '';
      await this.load();
    } catch (error: any) {
      this.error = error?.message ?? 'Impossible de créer cet encadrant.';
    } finally { this.saving = false; }
  }

  open(route: string): void { void this.router.navigate([route], { queryParams: { retour: '/onboarding' } }); }
  finish(): void { if (this.status?.complete) void this.router.navigate(['/menu-admin']); }
}
