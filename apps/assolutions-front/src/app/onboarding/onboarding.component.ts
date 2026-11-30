import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { OnboardingApiService, OnboardingStatus } from '../../services/onboarding-api.service';
import { AuthApiService } from '../../services/auth-api.service';
import { SaisonApiService } from '../../services/saison-api.service';
import { AppStore } from '../app.store';

@Component({
  selector: 'app-onboarding',
  templateUrl: './onboarding.component.html',
  styleUrls: ['./onboarding.component.css'],
  standalone: false,
})
export class OnboardingComponent implements OnInit {
  status: OnboardingStatus | null = null;
  loading = true;
  error = '';
  activeSeasonName = '';
  hasSeasons = false;

  constructor(
    private readonly api: OnboardingApiService,
    private readonly router: Router,
    private readonly auth: AuthApiService,
    private readonly saisons: SaisonApiService,
    private readonly store: AppStore,
  ) {}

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
      const [status, seasons] = await Promise.all([this.api.status(), this.saisons.list()]);
      const active = seasons.find(s => s.active);
      this.hasSeasons = seasons.length > 0;
      this.activeSeasonName = active?.nom ?? '';
      if (Number(active?.id ?? 0) !== Number(this.store.saison_active_reelle_id() ?? 0)) {
        const me = await this.auth.me();
        this.store.setProjects(me.projects);
      }
      this.status = status;
    } catch (error: any) {
      this.error = error?.message ?? 'Impossible de charger la configuration.';
    } finally {
      this.loading = false;
    }
  }

  open(route: string, create = false): void {
    if (['/groupe', '/adherent', '/professeur', '/contrat-prof', '/inscription'].includes(route)) {
      this.store.setConsultationSaison(null);
    }
    void this.router.navigate([route], {
      queryParams: { retour: '/onboarding', ...(create ? { creation: '1' } : {}) },
    });
  }

  finish(): void { if (this.status?.complete) void this.router.navigate(['/menu-admin']); }
}
