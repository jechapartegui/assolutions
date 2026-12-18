import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { OnboardingApiService } from '../../services/onboarding-api.service';

@Component({
  selector: 'app-public-landing',
  templateUrl: './public-landing.component.html',
  styleUrls: ['./public-landing.component.css'],
  standalone: false,
})
export class PublicLandingComponent {
  clubName = '';
  activity = '';
  email = '';
  clubEmail = '';
  phone = '';
  password = '';
  passwordConfirm = '';
  loading = false;
  error = '';
  success = '';

  constructor(
    private readonly onboardingApi: OnboardingApiService,
    private readonly router: Router,
  ) {}

  async submit(): Promise<void> {
    if (this.loading || this.success) return;
    this.error = '';
    this.success = '';

    if (!this.clubName.trim() || !this.activity.trim() || !this.email.trim() || !this.clubEmail.trim()) {
      this.error = 'Le nom, l’activité et les deux adresses email sont obligatoires.';
      return;
    }
    if (this.password !== this.passwordConfirm) {
      this.error = 'Les mots de passe ne correspondent pas.';
      return;
    }
    if (this.password.length < 8 || !/\d/.test(this.password)) {
      this.error = 'Le mot de passe doit contenir au moins 8 caractères et un chiffre.';
      return;
    }

    this.loading = true;
    try {
      const result = await this.onboardingApi.bootstrap({
        club_name: this.clubName.trim(),
        activity: this.activity.trim(),
        email: this.email.trim().toLowerCase(),
        club_email: this.clubEmail.trim().toLowerCase(),
        phone: this.phone.trim() || undefined,
        password: this.password,
      });
      this.success = `Le club « ${result.project_name} » est créé. Consultez la boîte de réception de ${result.email} et les courriers indésirables pour activer le compte. En cas de difficulté, contactez-nous.`;
      this.password = '';
      this.passwordConfirm = '';
    } catch (error: any) {
      this.error = error?.error?.message ?? error?.message ?? 'Impossible de créer le club pour le moment.';
    } finally {
      this.loading = false;
    }
  }

  login(): void {
    void this.router.navigate(['/login']);
  }
}
