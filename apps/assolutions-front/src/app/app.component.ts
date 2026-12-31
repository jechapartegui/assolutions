import { Component, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { projectAccent } from '@shared/lib/onboarding-plan';
import { StaticClass } from './global';
import { NotifJechaComponent } from './custom-notification/custom-notification.component';
import { environment } from '../environments/environment.prod';
import { ErrorService } from '../services/error.service';
import { NavigationEnd, Router } from '@angular/router';
import { AppStore } from './app.store';
import { distinctUntilChanged, filter, map, startWith, Subscription } from 'rxjs';
import { MenuType } from '../store/session.store';
import { ADMIN_NAVIGATION, AppNavGroup, AppNavLink, MEMBER_REGISTRATION, PROFESSOR_NAVIGATION, LEGACY_ADMIN_ROUTES } from './app-navigation';

type HelpAudience = 'USER' | 'PROF' | 'ADMIN';

type HelpTopic = {
  key: string;
  label: string;
  audience: HelpAudience;
  url: string;
};

@Component({
  standalone: false,
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css', './app-navigation.css', '../action-buttons.css'],
})
export class AppComponent implements OnInit, OnDestroy {
  title = 'AsSolutions';
  action!: string;
  isactive = false;
  helpOpen = false;
  openNavGroup: string | null = null;
  readonly adminNavigation = ADMIN_NAVIGATION;
  readonly professorNavigation = PROFESSOR_NAVIGATION;
  readonly registrationLink = MEMBER_REGISTRATION;
  private readonly adminHome: AppNavLink = { label: $localize`Pilotage`, icon: 'fa-house', path: '/menu-admin', menu: 'MENU-ADMIN' };
  private readonly memberHome: AppNavLink = { label: $localize`Menu`, icon: 'fa-house', path: '/menu', menu: 'MENU' };
  private readonly accountLink: AppNavLink = { label: $localize`Compte`, icon: 'fa-user-gear', path: '/mon-compte', menu: 'MON_COMPTE' };
  g: StaticClass;
  search_text = '';
  envt = environment;
  isPublic = false;
  defaultProjectLabel = $localize`Projet`;

  get selectedProjectAccent(): string { return projectAccent(this.store.selectedProject()?.couleur); }

  get isLegacyAdminRoute(): boolean {
    return LEGACY_ADMIN_ROUTES.has(this.router.url.split(/[?#]/)[0]);
  }

  get registrationsOpen(): boolean {
    return this.store.saison_active()?.inscriptions_ouvertes === true;
  }
  get memberNavigation(): AppNavLink[] {
    if (!this.store.isLoggedIn() || !this.store.hasProjet() || this.store.isAdmin()) return [];
    return [
      ...(this.registrationsOpen ? [this.registrationLink] : []),
      ...(this.store.isProf() ? this.professorNavigation : []),
    ];
  }

  get homeLink(): AppNavLink {
    return this.store.isAdmin() ? this.adminHome : this.memberHome;
  }

  get mobileShortcuts(): AppNavLink[] {
    if (!this.store.isLoggedIn()) return [];
    const teaching = this.store.isProf() && this.store.hasProjet()
      ? this.professorNavigation.filter(link => link.path === '/adherent' || link.path === '/seance')
      : [];
    if (this.store.isAdmin()) return [this.homeLink, ...teaching];
    return [this.homeLink, ...(teaching.length ? teaching : this.memberNavigation), this.accountLink];
  }

  isNavLinkActive(link: AppNavLink): boolean {
    const tree = this.router.createUrlTree([link.path], { queryParams: link.queryParams || {} });
    return this.router.isActive(tree, {
      paths: 'exact', matrixParams: 'ignored', fragment: 'ignored',
      queryParams: link.queryParams ? 'subset' : 'ignored',
    });
  }

  isGroupActive(group: AppNavGroup): boolean {
    // Operations and financial views stay in their group even while a detail
    // route/query is open; only the exact corresponding menu item is selected.
    return group.links.some(link => this.isNavLinkActive(link) ||
      (group.id === 'finance' && this.router.isActive(link.path, {
        paths: 'exact', queryParams: 'ignored', fragment: 'ignored', matrixParams: 'ignored',
      })));
  }

  navigateFromLink(link: AppNavLink): void {
    if (link.menu) this.selectMenu(link.menu);
    else this.closeMenu();
  }

  toggleNavGroup(group: AppNavGroup, event: Event): void {
    event.stopPropagation();
    const next = this.openNavGroup === group.id ? null : group.id;
    this.closeMenu();
    this.openNavGroup = next;
  }

  get mobileMoreActive(): boolean {
    if (this.mobileShortcuts.some(link => this.isNavLinkActive(link))) return false;
    return (this.store.isAdmin() ? this.adminNavigation.flatMap(group => group.links) : this.memberNavigation)
      .some(link => this.isNavLinkActive(link));
  }

  readonly helpTopics: HelpTopic[] = [
    { key: 'user-mon-compte', label: $localize`Mon compte`, audience: 'USER', url: '/tutos/01_Aide_utilisateur_Mon_compte.pdf' },
    { key: 'user-personne', label: $localize`Créer ou modifier une personne`, audience: 'USER', url: '/tutos/02_Aide_utilisateur_Personne.pdf' },
    { key: 'user-inscription', label: $localize`Inscription et paiement`, audience: 'USER', url: '/tutos/03_Aide_utilisateur_Inscription_et_paiement.pdf' },
    { key: 'user-seances', label: $localize`Séances, présences et essais`, audience: 'USER', url: '/tutos/04_Aide_utilisateur_Seances_et_essais.pdf' },
    { key: 'prof-adherents', label: $localize`Gérer les adhérents`, audience: 'PROF', url: '/tutos/01_Aide_prof_Adherents.pdf' },
    { key: 'prof-groupes', label: $localize`Gérer les groupes`, audience: 'PROF', url: '/tutos/02_Aide_prof_Groupes.pdf' },
    { key: 'prof-cours-seances', label: $localize`Cours et séances`, audience: 'PROF', url: '/tutos/03_Aide_prof_Cours_et_seances.pdf' },
    { key: 'prof-piloter-seance', label: $localize`Piloter une séance`, audience: 'PROF', url: '/tutos/04_Aide_prof_Piloter_une_seance.pdf' },
    { key: 'admin-centre-pilotage', label: $localize`Centre de pilotage`, audience: 'ADMIN', url: '/tutos/01_Aide_admin_Centre_de_pilotage.pdf' },
    { key: 'admin-saisons', label: $localize`Gérer les saisons`, audience: 'ADMIN', url: '/tutos/02_Aide_admin_Saisons.pdf' },
    { key: 'admin-tarifs', label: $localize`Tarifs d’inscription`, audience: 'ADMIN', url: '/tutos/03_Aide_admin_Tarifs_inscription.pdf' },
    { key: 'admin-codes-promo', label: $localize`Codes promotionnels`, audience: 'ADMIN', url: '/tutos/04_Aide_admin_Codes_promotionnels.pdf' },
    { key: 'admin-exigences', label: $localize`Exigences des dossiers`, audience: 'ADMIN', url: '/tutos/05_Aide_admin_Exigences_dossiers.pdf' },
    { key: 'admin-professeurs-contrats', label: $localize`Professeurs et contrats`, audience: 'ADMIN', url: '/tutos/06_Aide_admin_Professeurs_et_contrats.pdf' },
    { key: 'admin-lieux', label: $localize`Gérer les lieux`, audience: 'ADMIN', url: '/tutos/07_Aide_admin_Lieux.pdf' },
    { key: 'admin-finances', label: $localize`Gérer les finances`, audience: 'ADMIN', url: '/tutos/08_Aide_admin_Finances.pdf' },
    { key: 'admin-communication', label: $localize`Communication`, audience: 'ADMIN', url: '/tutos/09_Aide_admin_Communication.pdf' },
  ];

  @ViewChild(NotifJechaComponent, { static: true })
  child!: NotifJechaComponent;

  private sub?: Subscription;

  constructor(
    public erroservice: ErrorService,
    public globals: StaticClass,
    public router: Router,
    public store: AppStore,
  ) {
    this.g = globals;
    erroservice.changeEmitted$.subscribe((data) => this.DisplayError(data));
  }

  get visibleHelpTopics(): HelpTopic[] {
    if (this.store.isAdmin()) return this.helpTopics.filter((topic) => topic.audience === 'ADMIN');
    if (this.store.isProf()) {
      return this.helpTopics.filter((topic) => topic.audience === 'USER' || topic.audience === 'PROF');
    }
    return this.helpTopics.filter((topic) => topic.audience === 'USER');
  }

  ngOnInit(): void {
    this.sub = this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        map((e) => e.urlAfterRedirects.toLowerCase()),
        startWith(this.router.url.toLowerCase()),
        distinctUntilChanged(),
      )
      .subscribe((url) => {
        this.isPublic = this.isPublicUrl(url);
        this.closeMenu();
      });
  }

  ngOnDestroy(): void { this.sub?.unsubscribe(); }

  private isPublicUrl(url: string): boolean {
    const hasPublicSuffix = /(^|\/)[^?#]*-public(\/|$|\?)/.test(url);
    const inPublicSegment = /(^|\/)public(\/|$|\?)/.test(url);
    const embedParam = url.includes('embed=1');
    const onboardingPage = /(^|\/)demarrer(\/|$|\?)/.test(url);
    return /^\/super-admin(?:[/?#]|$)/.test(url) || hasPublicSuffix || inPublicSegment || onboardingPage || /(^|\/)(?:projets-publics|creer-compte)(?:[/?#]|$)/.test(url) || embedParam;
  }

  isact(event?: Event): void {
    event?.stopPropagation();
    const next = !this.isactive;
    this.closeMenu();
    this.isactive = next;
  }
  closeMenu(): void { this.isactive = false; this.helpOpen = false; this.openNavGroup = null; }
  selectMenu(menu: MenuType): void { this.store.updateSelectedMenu(menu); this.closeMenu(); }

  toggleHelp(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    const next = !this.helpOpen;
    this.closeMenu();
    this.helpOpen = next;
  }

  openHelpTopic(_topic: HelpTopic, event?: Event): void {
    event?.stopPropagation();
    this.closeMenu();
  }

  @HostListener('document:click') closeHelp(): void { this.closeMenu(); }
  @HostListener('document:keydown.escape') closeHelpOnEscape(): void {
    const trigger = this.openNavGroup ? 'nav-group-' + this.openNavGroup : this.helpOpen ? 'app-help-trigger' : this.isactive ? 'app-more-trigger' : null;
    this.closeMenu();
    if (trigger) {
      const element = document.getElementById(trigger);
      if (element && element.getClientRects().length) element.focus();
      else document.getElementById('app-mobile-more-trigger')?.focus();
    }
  }

  LogOut(): void {
    const errorService = ErrorService.instance;
    this.action = $localize`Se déconnecter`;
    this.closeMenu();
    this.store.clearSession();
    this.router.navigate(['/login']);
    errorService.emitChange(errorService.OKMessage(this.action));
  }

  Dashboard(): void {
    this.action = $localize`Afficher le tableau de bord`;
    this.router.navigate(['tdb']);
    this.closeMenu();
  }

  DisplayError(val: any): void { this.child.display_notification(val); }
}
