import { DataEsEquipment, dataEsName, dataEsAddress } from '@shared/lib/data-es';
import { DataEsPickerComponent } from '../component/data-es-picker/data-es-picker.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Component, ElementRef, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { BootstrapAddress, BootstrapLanguage, BootstrapVenue, normalizeBootstrapOptions, suggestedSeason, projectAccent, isFrenchCountry, DEFAULT_PROJECT_COLOR } from '@shared/lib/onboarding-plan';
import { OnboardingApiService } from '../../services/onboarding-api.service';
import { FieldIssue, FieldIssues, onboardingIssues, onboardingServerIssues } from './onboarding-feedback';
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
  attempted = false;
  private touched = new Set<string>();
  private serverIssues: FieldIssues = {};
  get issues(): FieldIssues { return { ...onboardingIssues(this), ...this.serverIssues }; }
  get invalidFields(): string[] { return this.attempted ? Object.keys(this.issues) : []; }
  fieldError(field: string): string {
    if (!this.attempted && !this.touched.has(field)) return '';
    const issue = this.issues[field];
    return issue ? this.issueMessage(issue) : '';
  }
  touch(field: string): void { this.touched.add(field); }
  clearServerFeedback(): void { this.error = ''; this.serverIssues = {}; }
  fieldLabel(field: string): string {
    const labels: Record<string, string> = {
      name: $localize`:@@public147.name:Nom du club *`,
      activity: $localize`:@@public147.activity:Activité principale *`,
      lang: $localize`:@@public147.language:Langue du projet`,
      color: $localize`:@@public147.color:Couleur du projet`,
      clubEmail: $localize`:@@public147.clubEmail:Email de contact du club *`,
      phone: $localize`:@@public147.phone:Téléphone`,
      street: $localize`:@@public147.street:Adresse (facultative)`,
      postal: $localize`:@@public147.postal:Code postal`,
      city: $localize`:@@public147.city:Ville`,
      country: $localize`:@@public147.country:Pays`,
      adminEmail: $localize`:@@public147.adminEmail:Email administrateur *`,
      password: $localize`:@@public147.password:Mot de passe *`,
      confirm: $localize`:@@public147.confirm:Confirmer le mot de passe *`,
      seasonName: $localize`:@@public147.seasonName:Nom de la saison *`,
      firstGroup: $localize`:@@public147.firstGroup:Premier groupe (facultatif)`,
      start: $localize`:@@public147.start:Date de début *`,
      end: $localize`:@@public147.end:Date de fin *`,
      venueName: $localize`:@@public147.venueName:Nom du lieu *`,
      venueAddress: $localize`:@@public147.venueAddress:Adresse du lieu *`,
    };
    return labels[field] ?? field;
  }
  focusField(field?: string): void {
    // Defer until Angular has rendered the feedback and re-enabled the form.
    setTimeout(() => {
      const target = field ? this.host.nativeElement.querySelector<HTMLElement>('#' + field) : this.host.nativeElement.querySelector<HTMLElement>('.as-form-feedback');
      if (!target) return;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'center' });
    });
  }
  private issueMessage(issue: FieldIssue): string {
    switch (issue) {
      case 'required': return $localize`:@@feedback150.required:Ce champ est obligatoire.`;
      case 'length': return $localize`:@@feedback150.length:Ce texte est trop long.`;
      case 'email': return $localize`:@@feedback150.email:Saisissez une adresse email valide (50 caractères maximum).`;
      case 'password': return $localize`:@@feedback150.password:Choisissez un mot de passe de 8 à 128 caractères avec au moins un chiffre.`;
      case 'mismatch': return $localize`:@@public147.passwordMismatch:Les mots de passe ne correspondent pas.`;
      case 'color': return $localize`:@@public147.invalidColor:La couleur doit être un code hexadécimal à six chiffres (#087c72).`;
      case 'postal': return $localize`:@@feedback150.postal:Pour une adresse française, saisissez un code postal à 5 chiffres.`;
      case 'date': return $localize`:@@feedback150.date:Saisissez une date valide.`;
      case 'period': return $localize`:@@feedback150.period:La date de fin doit être égale ou postérieure à la date de début.`;
      case 'duplicate': return $localize`:@@feedback150.duplicate:Cette adresse email est déjà utilisée. Connectez-vous ou utilisez une autre adresse.`;
      case 'equipment': return $localize`:@@feedback150.equipment:Sélectionnez un autre équipement ou dissociez la référence.`;
      default: return $localize`:@@feedback150.rejected:Cette valeur a été refusée. Vérifiez le champ et réessayez.`;
    }
  }
  success = false;
  createdProject = '';
  createdEmail = '';

  constructor(private readonly onboardingApi: OnboardingApiService, private readonly router: Router, private readonly host: ElementRef<HTMLElement>) {}
  get adminEmail(): string { return (this.sameEmail ? this.clubEmail : this.email).trim().toLowerCase(); }
  get previewColor(): string { return projectAccent(this.couleur); }
  get canLookup(): boolean { return this.lang === 'fr' && isFrenchCountry(this.address.Country); }
  get hasAddress(): boolean { return !![this.address.Street, this.address.PostCode, this.address.City].some(v => v?.trim()); }
  get addressLabel(): string { return [this.address.Street, [this.address.PostCode, this.address.City].filter(Boolean).join(' '), this.address.Country].filter(Boolean).join(', '); }
  setColor(color: string): void { this.couleur = color; this.clearServerFeedback(); }
  copyAddress(): void { if (this.hasAddress) this.venue.address = this.addressLabel; this.clearServerFeedback(); }
  chooseVenueDataEs(item: DataEsEquipment): void {
    this.clearServerFeedback();
    this.venueDataEs = item;
    this.venue = { name: dataEsName(item), address: dataEsAddress(item), data_es_id: item.equipment_id };
  }
  unlinkVenueDataEs(): void {
    this.clearServerFeedback();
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
    this.clearServerFeedback();
    this.address = { Street: item.street, PostCode: item.postCode, City: item.city, Country: 'France' };
    this.clearLookup();
  }

  ngOnDestroy(): void { this.clearLookup(); }

  async submit(): Promise<void> {
    if (this.loading || this.success) return;
    this.attempted = true;
    this.clearServerFeedback();
    if (this.invalidFields.length) {
      this.focusField(this.invalidFields[0]);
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
      this.focusField();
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
      if (error instanceof ApiError) {
        this.serverIssues = onboardingServerIssues(error.code, error.details, this.sameEmail);
        // Some Nest business exceptions use a string message rather than a code.
        if (!Object.keys(this.serverIssues).length) this.serverIssues = onboardingServerIssues(error.message, error.details, this.sameEmail);
        if (error.status === 409 && /adresse de contact/i.test(error.message) && !Object.keys(this.serverIssues).length) {
          this.serverIssues['clubEmail'] = 'duplicate';
        }
      }
      if (this.invalidFields.length) this.focusField(this.invalidFields[0]);
      else if (error instanceof ApiError && error.status === 0) this.error = $localize`:@@feedback150.network:Impossible de joindre le serveur. Vérifiez votre connexion puis réessayez.`;
      else if (error instanceof ApiError && error.status === 408) this.error = $localize`:@@feedback150.timeout:Le serveur met trop de temps à répondre. Vérifiez si votre compte a été créé avant de réessayer.`;
      else if (error instanceof ApiError && error.code === 'DATA_ES_UNAVAILABLE') this.error = $localize`:@@dataes149.saveUnavailable:Data ES est indisponible. Réessayez ou dissociez la référence pour enregistrer manuellement.`;
      else if (error instanceof ApiError && error.code === 'DATA_ES_NOT_FOUND') this.error = $localize`:@@dataes149.notFound:Équipement absent du référentiel. Le lieu local peut être conservé.`;
      else if (error instanceof ApiError && error.status === 409) this.error = $localize`:@@public147.conflict:Une adresse email est déjà utilisée par un compte ou un projet. Connectez-vous ou utilisez une autre adresse.`;
      else if (error instanceof ApiError && error.status === 400) this.error = $localize`:@@feedback150.badRequest:Le serveur a refusé les informations saisies. Vérifiez les champs du formulaire.`;
      else if (error instanceof ApiError && error.status === 403) this.error = $localize`:@@public147.disabled:La création publique de projet est momentanément indisponible.`;
      else if (error instanceof ApiError && error.status === 429) this.error = $localize`:@@public147.rate:Trop de tentatives. Réessayez plus tard.`;
      else this.error = $localize`:@@public147.serverError:Impossible de créer le club pour le moment. Réessayez ou contactez-nous.`;
      if (this.error) this.focusField();
    } finally { this.loading = false; }
  }
  login(): void {
    void this.router.navigate(['/login'], { queryParams: this.success ? { user: this.createdEmail } : {} });
  }
}
