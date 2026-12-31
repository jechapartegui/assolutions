import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { environment } from '../../environments/environment.prod';
import { ErrorService } from '../../services/error.service';
import { GlobalService } from '../../services/global.services';
import { MeResponse, PreLoginResponse, ProjetView, Session } from '@shared/lib/compte.interface';
import { AppStore } from '../app.store';
import { AuthApiService } from '../../services/auth-api.service';
import { ProjectApiService } from '../../services/project-api.service';
import { Login_VM } from '../../vm/login.vm';
import { AdhesionApiService } from '../../services/adhesion-api.service';
import { AdherentStore } from '../../store/adherent.store';
import { MenuStore } from '../../store/menu.store';

@Component({
  standalone: false,
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['../../workspace-ui.css', './login.component.css', '../../action-buttons.css'],
})
export class LoginComponent implements OnInit {
  @Output() loggedIn = new EventEmitter<void>();
  VM: Login_VM = new Login_VM();
  action: string;

  projets: ProjetView[] | null = null;
  projets_select: ProjetView | null = null;

  selectedLogin = false;
  showPassword = false;

  resetToken: string | null = null;
  resetMode = false;
  newPassword = '';
  newPasswordConfirm = '';

  /** Projet demandé depuis un lien externe : /login?context=CREATE&project=123 */
  requestedProjectId: number | null = null;
  requestedProject: any = null;

  @Input() context: 'REINIT' | 'ACTIVATION' | 'MAGIC' | 'SEANCE' | 'MENU' | 'ESSAI' | 'CREATE' = 'MENU';
  @Input() login_seance: string = null;

  loading = false;
  attempted = false;
  formError = '';
  get emailError(): boolean { return !this.VM.isLoginValid && (this.attempted || !!this.VM.compte.login); }
  clearFeedback(): void { this.formError = ''; }
  changeEmail(): void {
    this.clearFeedback();
    this.selectedLogin = false;
    this.VM.mdp_requis = false;
    this.VM.check_login = { key: false, value: '' };
    this.valide();
  }
  sessionRestoreError = false;
  libelle_titre: string = $localize`Saisissez votre email pour vous connecter`;

  constructor(
    private login_serv_nest: AuthApiService,
    private adhesion_serv: AdhesionApiService,
    private project_serv: ProjectApiService,
    private router: Router,
    private route: ActivatedRoute,
    public GlobalService: GlobalService,
    public store: AppStore,
    private adherentStore: AdherentStore,
    private menuStore: MenuStore,
  ) {
    this.VM.compte.login = environment.defaultlogin ?? '';
    this.VM.compte.password = environment.defaultpassword ?? '';
    this.validateLogin();
  }

  async ngOnInit(): Promise<void> {
    this.action = $localize`Chargement de la page`;
    const errorService = ErrorService.instance;

    const initialContext = this.context ?? 'MENU';
    const params = this.route.snapshot.queryParams;

    if ('context' in params) {
      try {
        this.context = params['context'];
        console.log(`Context de connexion : ${this.context}`);
      } catch (error) {
        const o = errorService.CreateError(
          this.action,
          $localize`Erreur sur la requête`
        );
        errorService.emitChange(o);
        await this.router.navigate(['/login']);
        return;
      }
    } else {
      this.context = initialContext;
    }

    if (params['user']) {
      this.VM.compte.login = String(params['user']).trim().toLowerCase();
      this.validateLogin();
    }

    this.requestedProjectId = this.readProjectIdFromParams(params);

    switch (this.context) {
      case 'ACTIVATION':
        await this.handleActivationLink(params);
        return;

      case 'MAGIC':
        await this.handleMagicLoginLink(params);
        return;

      case 'REINIT':
        await this.handleResetPasswordLink(params);
        return;

      case 'CREATE':
        await this.initCreateMode();
        break;

      case 'ESSAI':
        this.libelle_titre = $localize`Saisissez une adresse mail pour vous connecter et essayer la séance`;
        break;

      case 'SEANCE':
        this.libelle_titre = $localize`Connectez-vous pour répondre au sondage de présence`;

        if (this.login_seance) {
          this.VM.compte.login = this.login_seance;
          this.validateLogin();
          this.Login();
        }

        break;

      case 'MENU':
      default:
        this.libelle_titre = $localize`Saisissez votre email pour vous connecter`;
        break;
    }

    if (!this.VM.compte.login) {
      this.VM.compte.login = environment.defaultlogin ?? '';
      this.validateLogin();
    }

    // On ne doit pas forcer un email alors que le même navigateur possède
    // déjà un JWT. La route protégée vérifie /auth/me avant de l'utiliser.
    // Ne pas détourner les liens d'activation, de connexion magique, de
    // réinitialisation ou d'inscription d'un autre compte.
    this.sessionRestoreError = params['sessionRetry'] === '1';
    const ordinaryLogin = this.context === 'MENU' || this.context === 'ESSAI';
    const explicitUser = !!params['user'] || !!params['created'] || !!params['activationMail'];
    const storedToken =
      localStorage.getItem('auth_token') || sessionStorage.getItem('auth_token');
    if (ordinaryLogin && !explicitUser && !this.sessionRestoreError && storedToken) {
      this.loading = true;
      try {
        await this.router.navigateByUrl(this.sessionDestination());
      } finally {
        this.loading = false;
      }
    }
  }

  private sessionDestination(): string {
    const redirect = this.redirectUrl;
    // Uniquement des chemins internes, jamais de boucle vers /login.
    if (
      redirect && redirect.startsWith('/') &&
      !redirect.startsWith('//') && !redirect.startsWith('/\\') &&
      !/^\/login(?:[/?#]|$)/i.test(redirect)
    ) {
      return redirect;
    }
    return '/menu';
  }

  retryStoredSession(): void {
    this.sessionRestoreError = false;
    void this.router.navigateByUrl(this.sessionDestination());
  }

  private activationProcessingKey: string | null = null;
  private activationDoneKey: string | null = null;

  private async handleActivationLink(params: any): Promise<void> {
    const errorService = ErrorService.instance;
    this.action = $localize`Activer le compte`;

    const token = params['token'];
    const user = params['user'];

    if (!token || !user) {
      const o = errorService.CreateError(
        this.action,
        $localize`Lien d'activation incomplet`
      );
      errorService.emitChange(o);

      await this.router.navigate(['/login'], {
        replaceUrl: true,
      });
      return;
    }

    const login = String(user).trim().toLowerCase();
    const activationKey = `${login}|${token}`;

    if (
      this.activationProcessingKey === activationKey ||
      this.activationDoneKey === activationKey
    ) {
      return;
    }

    this.activationProcessingKey = activationKey;
    this.loading = true;

    try {
      const mr = await this.login_serv_nest.activate(login, token);
      this.activationDoneKey = activationKey;
      this.VM.compte.login = login;
      this.VM.mode = mr.mode;

      const o = errorService.OKMessage(
        $localize`Compte activé. Connexion réussie.`
      );
      errorService.emitChange(o);

      await this.openSession(mr);
    } catch (error: any) {
      const o = errorService.CreateError(
        this.action,
        error?.message ?? $localize`Lien d'activation invalide ou expiré`
      );
      errorService.emitChange(o);

      await this.router.navigate(['/login'], {
        replaceUrl: true,
      });
    } finally {
      this.activationProcessingKey = null;
      this.loading = false;
    }
  }

  private async handleMagicLoginLink(params: any): Promise<void> {
    const errorService = ErrorService.instance;
    this.action = $localize`Connexion par email`;

    const token = params['token'];
    const user = params['user'];

    if (!token || !user) {
      const o = errorService.CreateError(
        this.action,
        $localize`Lien de connexion incomplet`
      );
      errorService.emitChange(o);
      await this.router.navigate(['/login'], { replaceUrl: true });
      return;
    }

    this.loading = true;

    try {
      const login = String(user).trim().toLowerCase();
      const mr = await this.login_serv_nest.loginWithToken(login, token);
      this.VM.compte.login = login;
      this.VM.mode = mr.mode;

      const o = errorService.OKMessage($localize`Connexion réussie`);
      errorService.emitChange(o);
      await this.openSession(mr);
    } catch (error: any) {
      const o = errorService.CreateError(
        this.action,
        error?.message ?? $localize`Lien de connexion invalide ou expiré`
      );
      errorService.emitChange(o);
      await this.router.navigate(['/login'], { replaceUrl: true });
    } finally {
      this.loading = false;
    }
  }

  private async handleResetPasswordLink(params: any): Promise<void> {
    const errorService = ErrorService.instance;
    this.action = $localize`Réinitialiser le mot de passe`;

    const token = params['token'];
    const user = params['user'];

    if (!token || !user) {
      const o = errorService.CreateError(
        this.action,
        $localize`Lien de réinitialisation incomplet`
      );
      errorService.emitChange(o);
      this.router.navigate(['/login']);
      return;
    }

    this.loading = true;

    try {
      await this.login_serv_nest.checkResetToken(user, token);

      this.VM.compte.login = String(user).trim().toLowerCase();
      this.resetToken = token;
      this.resetMode = true;
      this.VM.mdp_requis = false;
      this.selectedLogin = true;
      this.libelle_titre = $localize`Mot de passe facultatif`;
    } catch (error: any) {
      const o = errorService.CreateError(
        this.action,
        error?.message ?? $localize`Lien invalide ou expiré`
      );
      errorService.emitChange(o);
      this.router.navigate(['/login']);
    } finally {
      this.loading = false;
    }
  }

  async ValiderNouveauMotDePasse(): Promise<void> {
    const errorService = ErrorService.instance;
    this.action = $localize`Définir le mot de passe`;

    if (!this.resetToken || this.loading) return;
    this.clearFeedback();

    if (this.newPassword !== this.newPasswordConfirm) {
      this.formError = $localize`:@@public147.passwordMismatch:Les mots de passe ne correspondent pas.`;
      const o = errorService.CreateError(
        this.action,
        $localize`Les mots de passe ne correspondent pas`
      );
      errorService.emitChange(o);
      return;
    }

    const cleanPassword = this.newPassword?.trim() ?? '';

    if (cleanPassword) {
      this.validatePassword(cleanPassword);
      if (!this.VM.isPasswordValid) {
        this.formError = $localize`Le mot de passe doit contenir au moins 8 caractères et un nombre`;
        const o = errorService.CreateError(
          this.action,
          $localize`Le mot de passe doit contenir au moins 8 caractères et un nombre`
        );
        errorService.emitChange(o);
        return;
      }
    }

    this.loading = true;
    try {
      await this.login_serv_nest.setPasswordWithToken(
        this.VM.compte.login,
        this.resetToken,
        cleanPassword
      );

      const o = errorService.OKMessage(
        cleanPassword
          ? $localize`Mot de passe enregistré. Vous pouvez maintenant vous connecter.`
          : $localize`Aucun mot de passe enregistré. Vous pourrez vous connecter par email.`
      );
      errorService.emitChange(o);

      window.location.href = '/login';
    } catch (error: any) {
      this.formError = errorService.getMessage(error);
      const o = errorService.CreateError(
        this.action,
        error?.message ?? $localize`Erreur inconnue`
      );
      errorService.emitChange(o);
    } finally { this.loading = false; }
  }

  private readProjectIdFromParams(params: any): number | null {
    const raw = params['projectId'] ?? params['project'] ?? params['projetId'] ?? params['idProjet'] ?? params['id'];
    const id = raw !== undefined && raw !== null && raw !== '' ? Number(raw) : null;
    return id !== null && Number.isFinite(id) && id > 0 ? id : null;
  }

  private async initCreateMode(): Promise<void> {
    const errorService = ErrorService.instance;

    if (!this.requestedProjectId) {
      this.libelle_titre = $localize`Lien d'inscription incomplet : aucun projet n'est indiqué.`;
      return;
    }

    this.loading = true;
    try {
      this.requestedProject = await this.project_serv.get(this.requestedProjectId);
      const nomProjet = this.requestedProject?.nom ? ` ${this.requestedProject.nom}` : '';
      this.libelle_titre = $localize`Connectez-vous ou créez un compte pour vous inscrire au projet${nomProjet}`;
    } catch (error: any) {
      const o = errorService.CreateError(
        $localize`Chargement du projet`,
        error?.message ?? $localize`Projet introuvable`,
      );
      errorService.emitChange(o);
      this.libelle_titre = $localize`Projet introuvable ou inaccessible.`;
    } finally {
      this.loading = false;
    }
  }

  get canCreateAccount(): boolean {
    return this.context === 'CREATE' && !!this.requestedProjectId;
  }

  get hasNoProject(): boolean {
    return !!this.projets && this.projets.length === 0;
  }

  get hasManyProjects(): boolean {
    return !!this.projets && this.projets.length > 1;
  }

  validateLogin() {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    this.VM.isLoginValid = emailRegex.test(this.VM.compte.login ?? '');
    this.valide();
  }

  validatePassword(mdp: string) {
    const value = mdp ?? '';
    const hasMinLength = value.length >= 8;
    const hasNumber = /\d/.test(value);
    this.VM.isPasswordValid = hasMinLength && hasNumber;
    this.valide();
  }

  valide() {
    if (this.VM.mdp_requis) {
      this.VM.isValid = this.VM.isLoginValid && this.VM.isPasswordValid;
    } else {
      this.VM.isValid = this.VM.isLoginValid;
    }
  }

  onKeyPress(event: KeyboardEvent) {
    if (event.key === 'Enter' && !this.loading) void this.Login();
  }

  private get redirectUrl(): string | null {
    return this.route.snapshot.queryParamMap.get('redirect');
  }

  private isSeanceRedirect(): boolean {
    const redirect = this.redirectUrl ?? '';
    return redirect.startsWith('/ma-seance');
  }

  async Login() {
    if (this.loading) return;
    this.action = $localize`Se connecter`;
    const errorService = ErrorService.instance;
    this.attempted = true;
    this.clearFeedback();
    this.validateLogin();
    if (!this.VM.isLoginValid) return;
    if (this.VM.mdp_requis) {
      this.validatePassword(this.VM.compte.password);
      if (!this.VM.isPasswordValid) return;
    }

    this.loading = true;
    try {
      if (this.VM.check_login.key === false) {
        this.action = $localize`Validation de l'email`;
        const prelogin: PreLoginResponse = await this.login_serv_nest.prelogin(this.VM.compte.login);
        this.VM.check_login = { key: true, value: '' };
        this.VM.mode = prelogin.mode;
        this.VM.mdp_requis = prelogin.password_required;
        this.selectedLogin = this.VM.mdp_requis;
        if (this.VM.mdp_requis) return;
      }
      this.action = this.VM.mdp_requis ? $localize`Connexion avec mot de passe` : $localize`Connexion`;
      const mr = await this.login_serv_nest.login(this.VM.compte.login, this.VM.mdp_requis ? this.VM.compte.password : '');
      await this.openSession(mr);
    } catch (error: unknown) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'ACTIVATION_EMAIL_RESENT') {
        errorService.emitChange(errorService.CreateError(this.action, error));
        this.VM.check_login = { key: false, value: '' };
        return;
      }
      this.formError = errorService.getMessage(error);
      this.VM.check_login = { key: false, value: this.formError };
      this.resetProjectCaches();
      this.store.clearSession();
      // Keep the password step available on a failed password attempt.
      if (this.VM.mdp_requis) this.VM.check_login = { key: true, value: this.formError };
    } finally { this.loading = false; }
  }

  private getAutoProject(
    projectFromContext: ProjetView | null | undefined,
    projets: ProjetView[],
  ): ProjetView | null {
    if (projectFromContext) return projectFromContext;

    if (projets.length === 0) return null;

    if (projets.length === 1) return projets[0];

    const projetsAvecDroits = projets.filter(p =>
      !!p.rights?.adherent ||
      !!p.rights?.prof
    );

    return projetsAvecDroits.length === 1 ? projetsAvecDroits[0] : null;
  }

  private async openSession(mr: MeResponse): Promise<void> {
    this.VM.mode = mr.mode;

    if (mr.mode === 'ADMIN') {
      if (!mr.projects || mr.projects.length === 0 || mr.projects.length > 1) {
        const errorService = ErrorService.instance;
        const o = errorService.CreateError(
          this.action,
          $localize`Aucun projet associé au compte`
        );
        errorService.emitChange(o);
        return;
      }

      const s: Session = {
        token: mr.token,
        mode: mr.mode,
        compte: mr.compte,
        projects: mr.projects,
        selectedProjectId: mr.projects[0].id,
        rights: mr.projects[0].rights,
      };
      await this.store.setSession(s);

      this.resetProjectCaches();
      this.store.selectProject(mr.projects[0].id);
      this.navigateAfterProjectSelection();
      return;
    }

    const errorService = ErrorService.instance;
    this.VM.compte = mr.compte;
    this.action = $localize`Lister les projets associés au compte`;

    try {
      // /auth/login (mr) contient la saison active complete. L'ancien endpoint
      // /adhesion est encore utile pour les droits/projets, mais sa saison_active
      // historique ne contient pas tous les champs Saison (notamment
      // tarif_avant_groupes et inscriptions_ouvertes). On fusionne donc la
      // saison renvoyee par l'authentification avant de construire la session.
      const adhesionProjects = await this.adhesion_serv.get();
      const authProjectsById = new Map(
        (mr.projects ?? []).map((project) => [Number(project.id), project]),
      );
      const projets: ProjetView[] = adhesionProjects.map((project) => {
        const authProject = authProjectsById.get(Number(project.id));
        return {
          ...project,
          lang: authProject?.lang ?? project.lang,
          saison_active: authProject?.saison_active
            ? { ...project.saison_active, ...authProject.saison_active }
            : project.saison_active,
        };
      });
      this.VM.projets = projets;

      const projectFromContext = this.findRequestedProject(projets);
      const autoProject = this.getAutoProject(projectFromContext, projets);

      const s: Session = {
        token: mr.token,
        mode: mr.mode,
        compte: mr.compte,
        projects: projets,
        selectedProjectId: autoProject?.id ?? null,
        rights: autoProject?.rights ?? null,
      };

      await this.store.setSession(s);

      if (autoProject) {
        this.resetProjectCaches();
        this.store.selectProject(autoProject.id);
        this.navigateAfterProjectSelection();
        return;
      }

      if (projets.length > 1) {
        this.projets = projets;
        this.projets_select = projectFromContext;
        return;
      }

      this.projets = [];
      this.projets_select = null;
      const o = errorService.OKMessage($localize`Connexion réussie`);
      errorService.emitChange(o);
      this.router.navigate(['/mon-compte']);
    } catch (error: any) {
      const o = errorService.CreateError(
        this.action,
        error?.message ?? $localize`Erreur inconnue`
      );
      errorService.emitChange(o);
      this.resetProjectCaches();
      this.store.clearSession();
      this.formError = errorService.getMessage(error);
      this.VM.check_login = { key: false, value: this.formError };
    }
  }

  private findRequestedProject(projets: ProjetView[]): ProjetView | null {
    if (!this.requestedProjectId) return null;
    return projets.find((p) => Number(p.id) === Number(this.requestedProjectId)) ?? null;
  }

  private resetProjectCaches(): void {
    this.menuStore.reset();
    this.adherentStore.reset();
  }

  private navigateAfterProjectSelection(): void {
    const redirect = this.redirectUrl;

    if (this.context === 'SEANCE' || this.isSeanceRedirect()) {
      this.store.updateSelectedMenu('MA-SEANCE');

      if (redirect) {
        this.router.navigateByUrl(redirect);
        return;
      }

      this.loggedIn.emit();
      return;
    }

    if (redirect) {
      this.router.navigateByUrl(redirect);
      return;
    }

    if (this.VM.mode === 'APPLI') {
      this.store.updateSelectedMenu('MENU');
      this.router.navigate(['/menu']);
    } else {
      this.store.updateSelectedMenu('MENU-ADMIN');
      this.router.navigate(['/menu-admin']);
    }
  }

  LogOut() {
    this.action = $localize`Se déconnecter`;
    const errorService = ErrorService.instance;
    this.resetProjectCaches();
    this.store.clearSession();
    this.projets = null;
    this.projets_select = null;
    this.selectedLogin = false;
    this.VM.mdp_requis = false;
    this.VM.check_login = { key: false, value: '' };
    this.clearFeedback();
    const o = errorService.OKMessage(this.action);
    errorService.emitChange(o);
    this.router.navigate(['/login']);
  }

  ReinitMDP() {
    if (!this.VM.isLoginValid) return;

    const c = window.confirm($localize`Voulez-vous définir ou modifier votre mot de passe ?`);
    if (!c) return;

    this.action = $localize`Définir ou modifier le mot de passe`;
    const errorService = ErrorService.instance;

    this.login_serv_nest
      .reinit_mdp(this.VM.compte.login)
      .then((ok) => {
        if (ok) {
          const o = errorService.OKMessage(this.action);
          errorService.emitChange(o);
        } else {
          const o = errorService.UnknownError(this.action);
          errorService.emitChange(o);
        }
      })
      .catch((error: Error) => {
        const o = errorService.CreateError(this.action, error.message);
        errorService.emitChange(o);
        this.loading = false;
      });
  }

  goCreateAccount() {
    if (!this.canCreateAccount) return;

    this.router.navigate(['/creer-compte'], {
      queryParams: { context: 'CREATE', projectId: this.requestedProjectId },
    });
  }

  SelectProject(event: any) {
    this.projets_select = this.projets?.find((x) => x.id == event) ?? null;
  }

  async ConnectToProject() {
    this.action = $localize`Se connecter au projet`;
    const errorService = ErrorService.instance;

    if (!this.projets_select) {
      const o = errorService.CreateError(
        this.action,
        $localize`Pas de projet sélectionné`
      );
      errorService.emitChange(o);
      return;
    }

    try {
      this.resetProjectCaches();
      this.store.selectProject(this.projets_select.id);
      this.navigateAfterProjectSelection();
      const o = errorService.OKMessage(this.action);
      errorService.emitChange(o);
    } catch (err: any) {
      const msg = err?.message || 'Erreur inconnue';
      const o = errorService.CreateError(this.action, msg);
      errorService.emitChange(o);

      this.resetProjectCaches();
      this.store.clearSession();
      await this.router.navigate(['/login']);
    }
  }

  togglePassword() {
    this.showPassword = !this.showPassword;
  }
}
