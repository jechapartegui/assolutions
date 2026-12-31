import { DataEsEquipment, dataEsName, dataEsAddress } from '@shared/lib/data-es';
import { DataEsPickerComponent } from '../component/data-es-picker/data-es-picker.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Component, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { BootstrapAddress, BootstrapLanguage, BootstrapVenue, normalizeBootstrapOptions, suggestedSeason, projectAccent, isFrenchCountry, DEFAULT_PROJECT_COLOR } from '@shared/lib/onboarding-plan';
import { OnboardingApiService } from '../../services/onboarding-api.service';
import { ApiError } from '../../services/api-client.service';
import { FrenchAddressSuggestion, searchFrenchAddresses } from '../../services/french-address.service';

@Component({
  selector: 'app-public-landing',
  templateUrl: './public-landing.component.html',
  styleUrls: ['../../workspace-ui.css', '../../action-buttons.css', '../../public-workspace.css', './public-landing.component.css'],
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, DataEsPickerComponent],
})
export class PublicLandingComponent implements OnDestroy {
  clubName = '';
  activity = '';
  email = '';
  clubEmail = '';
  phone = '';
  password = '';
  passwordConfirm = '';
  sameEmail = true;
  showPassword = false;
  lang: BootstrapLanguage = 'fr';
  couleur = DEFAULT_PROJECT_COLOR;
  presets = ['#087c72', '#245c86', '#5446a0', '#9d3547', '#a65319', '#253547'];
  address: BootstrapAddress = { Street: '', PostCode: '', City: '', Country: 'France' };
  seasonEnabled = false;
  season = suggestedSeason();
  venueEnabled = false;
  venue: BootstrapVenue = { name: '', address: '' };
  venueDataEs: DataEsEquipment | null = null;
  suggestions: FrenchAddressSuggestion[] = [];
  addressState: 'idle' | 'loading' | 'empty' | 'failed' = 'idle';
  private timer?: ReturnType<typeof setTimeout>;
  private lookup?: AbortController;
  loading = false;
  error = '';
  success = false;
  createdProject = '';
  createdEmail = '';

  constructor(private readonly onboardingApi: OnboardingApiService, private readonly router: Router) {}
  get adminEmail(): string { return (this.sameEmail ? this.clubEmail : this.email).trim().toLowerCase(); }
  get previewColor(): string { return projectAccent(this.couleur); }
  get canLookup(): boolean { return this.lang === 'fr' && isFrenchCountry(this.address.Country); }
  get hasAddress(): boolean { return !![this.address.Street, this.address.PostCode, this.address.City].some(v => v?.trim()); }
  get addressLabel(): string { return [this.address.Street, [this.address.PostCode, this.address.City].filter(Boolean).join(' '), this.address.Country].filter(Boolean).join(', '); }
  setColor(color: string): void { this.couleur = color; }
  copyAddress(): void { if (this.hasAddress) this.venue.address = this.addressLabel; }
  chooseVenueDataEs(item: DataEsEquipment): void {
    this.venueDataEs = item;
    this.venue = { name: dataEsName(item), address: dataEsAddress(item), data_es_id: item.equipment_id };
  }
  unlinkVenueDataEs(): void {
    this.venueDataEs = null;
    this.venue = { name: this.venue.name, address: this.venue.address };
  }

  clearLookup(): void {
    clearTimeout(this.timer);
    this.lookup?.abort();
    this.lookup = undefined;
    this.suggestions = [];
    this.addressState = 'idle';
  }

  searchAddress(value: string): void {
    this.clearLookup();
    if (!this.canLookup || value.trim().length < 4) return;
    this.addressState = 'loading';
    this.timer = setTimeout(async () => {
      const controller = new AbortController();
      this.lookup = controller;
      try {
        const results = await searchFrenchAddresses(value, controller.signal);
        if (controller.signal.aborted) return;
        this.suggestions = results;
        this.addressState = results.length ? 'idle' : 'empty';
      } catch {
        if (!controller.signal.aborted) this.addressState = 'failed';
      }
    }, 350);
  }

  chooseAddress(item: FrenchAddressSuggestion): void {
    this.address = { Street: item.street, PostCode: item.postCode, City: item.city, Country: 'France' };
    this.clearLookup();
  }

  ngOnDestroy(): void { this.clearLookup(); }

  async submit(): Promise<void> {
    if (this.loading || this.success) return;
    this.error = '';
    const isEmail = (v: string) => v.length <= 50 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    if (!this.clubName.trim() || !this.activity.trim() || !isEmail(this.adminEmail) || !isEmail(this.clubEmail.trim())) {
      this.error = $localize`:@@public147.invalidIdentity:Renseignez le nom, l’activité et les adresses email valides.`;
      return;
    }
    if (this.password.length < 8 || !/\d/.test(this.password) || this.password.length > 128) {
      this.error = $localize`:@@public147.invalidPassword:Le mot de passe doit contenir au moins 8 caractères et un chiffre.`;
      return;
    }
    if (this.password !== this.passwordConfirm) {
      this.error = $localize`:@@public147.passwordMismatch:Les mots de passe ne correspondent pas.`;
      return;
    }
    let opts: ReturnType<typeof normalizeBootstrapOptions>;
    try {
      opts = normalizeBootstrapOptions({
        lang: this.lang, couleur: this.couleur,
        adresse: this.hasAddress ? this.address : undefined,
        season: this.seasonEnabled ? this.season : undefined,
        venue: this.venueEnabled ? this.venue : undefined,
      });
    } catch (error) {
      switch ((error as Error).message) {
        case 'ONBOARDING_COLOR_INVALID': this.error = $localize`:@@public147.invalidColor:La couleur doit être un code hexadécimal à six chiffres (#087c72).`; break;
        case 'ONBOARDING_ADDRESS_INVALID': this.error = $localize`:@@public147.invalidAddress:Complétez la rue, la ville, le pays et le code postal pour une adresse française.`; break;
        case 'ONBOARDING_SEASON_INVALID': this.error = $localize`:@@public147.invalidSeason:Vérifiez le nom et les dates de la saison (début avant ou égal à la fin).`; break;
        case 'ONBOARDING_GROUP_INVALID': this.error = $localize`:@@public147.invalidGroup:Vérifiez le nom du groupe.`; break;
        case 'ONBOARDING_VENUE_INVALID': this.error = $localize`:@@public147.invalidVenue:Renseignez le nom et l’adresse du lieu.`; break;
        default: this.error = $localize`:@@public147.invalidOptions:Vérifiez les options du projet.`;
      }
      return;
    }
    this.clearLookup();
    this.loading = true;
    try {
      const result = await this.onboardingApi.bootstrap({
        club_name: this.clubName.trim(), activity: this.activity.trim(),
        email: this.adminEmail, club_email: this.clubEmail.trim().toLowerCase(),
        phone: this.phone.trim() || undefined, password: this.password,
        lang: opts.lang, couleur: opts.couleur,
        adresse: opts.adresse ?? undefined,
        season: opts.season ? { ...opts.season, group_name: opts.season.group_name ?? undefined } : undefined,
        venue: opts.venue ?? undefined,
      });
      this.createdProject = result.project_name;
      this.createdEmail = result.email;
      this.success = true;
      this.password = this.passwordConfirm = '';
    } catch (error: unknown) {
      if (error instanceof ApiError && error.code === 'DATA_ES_UNAVAILABLE') this.error = $localize`:@@dataes149.saveUnavailable:Data ES est indisponible. Réessayez ou dissociez la référence pour enregistrer manuellement.`;
      else if (error instanceof ApiError && error.code === 'DATA_ES_NOT_FOUND') this.error = $localize`:@@dataes149.notFound:Équipement absent du référentiel. Le lieu local peut être conservé.`;
      else if (error instanceof ApiError && error.status === 409) this.error = $localize`:@@public147.conflict:Une adresse email est déjà utilisée par un compte ou un projet. Connectez-vous ou utilisez une autre adresse.`;
      else if (error instanceof ApiError && error.status === 403) this.error = $localize`:@@public147.disabled:La création publique de projet est momentanément indisponible.`;
      else if (error instanceof ApiError && error.status === 429) this.error = $localize`:@@public147.rate:Trop de tentatives. Réessayez plus tard.`;
      else this.error = $localize`:@@public147.serverError:Impossible de créer le club pour le moment. Réessayez ou contactez-nous.`;
    } finally { this.loading = false; }
  }
  login(): void {
    void this.router.navigate(['/login'], { queryParams: this.success ? { user: this.createdEmail } : {} });
  }
}
