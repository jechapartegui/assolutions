import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AppStore } from '../app.store';
import { SaisonApiService } from '../../services/saison-api.service';
import { BugReportApiService, BugReportSeverity } from '../../services/bug-report-api.service';
import { MenuType } from '../../store/session.store';
import { OnboardingApiService, OnboardingStatus } from '../../services/onboarding-api.service';
import { AuthApiService } from '../../services/auth-api.service';

type AdminTile = {
  label: string;
  icon: string;
  menu: MenuType;
  route?: string;
  queryParams?: Record<string, any>;
  disabled?: boolean;
  hint?: string;
  action?: 'BUG_REPORT';
};

type AdminSection = {
  title: string;
  subtitle?: string;
  tiles: AdminTile[];
};

type BugReportForm = {
  title: string;
  description: string;
  screen: string;
  severity: BugReportSeverity;
  steps: string;
  expected: string;
  actual: string;
};

@Component({
  standalone: false,
  selector: 'app-menu-admin',
  templateUrl: './menu-admin.component.html',
  styleUrls: ['../../workspace-ui.css', './menu-admin.component.css', '../../action-buttons.css'],
})
export class MenuAdminComponent implements OnInit {
  saisons: any[] = [];
  selectedSaisonId: number | null = null;
  loadingSaisons = false;
  readiness: OnboardingStatus | null = null;
  readinessLoading = false;
  readinessError = '';
  copied = false;
  setupExpanded = true;
  savingDefaults = false;

  bugReportOpen = false;
  bugReportSending = false;
  bugReportSuccess = '';
  bugReportError = '';
  bugReport: BugReportForm = this.createEmptyBugReport();

  sections: AdminSection[] = [
    {
      title: $localize`:@@admin.seasonManagement.title:Gestion de la saison`,
      subtitle: $localize`:@@admin.seasonManagement.subtitle:Adhérents, groupes, cours et séances de la saison consultée`,
      tiles: [
        {
          label: $localize`:@@admin.members:Adhérents`,
          icon: 'fa-users',
          menu: 'ADHERENT',
          route: '/adherent',
          hint: $localize`:@@admin.membersHint:Rechercher, créer et mettre à jour les personnes du club`,
        },
        {
          label: $localize`:@@admin.sessions:Séances`,
          icon: 'fa-calendar-days',
          menu: 'SEANCE',
          route: '/seance',
          hint: $localize`:@@admin.sessionsHint:Consulter les séances, présences, essais et encadrants`,
        },
        {
          label: 'Calendriers Google',
          icon: 'fa-calendar-days',
          menu: 'SEANCE',
          route: '/calendrier',
          hint: 'Gérer les agendas, les destinataires et la synchronisation des séances',
        },
        {
          label: $localize`:@@admin.classes:Cours`,
          icon: 'fa-chalkboard-user',
          menu: 'COURS',
          route: '/cours',
          hint: $localize`:@@admin.classesHint:Organiser les séries récurrentes qui génèrent les séances`,
        },
        {
          label: $localize`:@@admin.groups:Groupes`,
          icon: 'fa-layer-group',
          menu: 'GROUPE',
          route: '/groupe',
          hint: $localize`:@@admin.groupsHint:Structurer les adhérents et les critères d’accès aux activités`,
        },
      ],
    },
    {
      title: $localize`:@@admin.registrationManagement.title:Gestion des inscriptions`,
      subtitle: $localize`:@@admin.registrationManagement.subtitle:Offres, dossiers, paiements et règles du parcours d’inscription`,
      tiles: [
        {
          label: $localize`:@@admin.registrationFees:Tarifs d'inscription`,
          icon: 'fa-tags',
          menu: 'INSCRIPTION',
          route: '/inscription',
          hint: $localize`:@@admin.registrationFeesHint:Configurer les offres, tarifs et conditions d’éligibilité`,
        },
        {
          label: $localize`:@@admin.registrationTracking:Suivi des inscriptions`,
          icon: 'fa-route',
          menu: 'TRACES_PAIEMENT',
          route: '/suivi-inscriptions',
          hint: $localize`:@@admin.registrationTrackingHint:Diagnostiquer les dossiers, paiements, événements et finalisations`,
        },
        {
          label: $localize`:@@admin.promoCodes:Codes promotionnels`,
          icon: 'fa-ticket',
          menu: 'INSCRIPTION',
          route: '/codes-promo',
          hint: $localize`:@@admin.promoCodesHint:Créer les réductions applicables aux offres d’inscription`,
        },
        {
          label: $localize`:@@admin.requirements:Exigences des dossiers`,
          icon: 'fa-list-check',
          menu: 'INSCRIPTION',
          route: '/exigences-dossier',
          hint: $localize`:@@admin.requirementsHint:Définir les pièces, consentements et validations obligatoires`,
        },
        {
          label: 'CRA professeurs',
          icon: 'fa-clock',
          menu: 'CONTRAT_PROF',
          route: '/cra-admin',
          hint: 'Contrôler et valider les CRA mensuels avant facturation',
        },
        {
          label: $localize`:@@admin.instructorContracts:Contrats professeurs`,
          icon: 'fa-file-signature',
          menu: 'CONTRAT_PROF',
          route: '/contrat-prof',
          hint: $localize`:@@admin.instructorContractsHint:Gérer les engagements et conditions des encadrants`,
        },
      ],
    },
    {
      title: $localize`:@@admin.finance.title:Finances`,
      subtitle: $localize`:@@admin.finance.subtitle:Budget, flux financiers, paiements, trésorerie et matériel`,
      tiles: [
        {
          label: $localize`:@@admin.financeDashboard:Tableau finance`,
          icon: 'fa-chart-pie',
          menu: 'COMPTA',
          route: '/comptabilite',
          queryParams: { vue: 'DASHBOARD' },
          hint: $localize`:@@admin.financeDashboardHint:Voir rapidement la situation financière de la saison`,
        },
        {
          label: $localize`:@@admin.budget:Budget`,
          icon: 'fa-calculator',
          menu: 'COMPTA',
          route: '/comptabilite',
          queryParams: { vue: 'BUDGET' },
          hint: $localize`:@@admin.budgetHint:Préparer et suivre le budget par classe comptable`,
        },
        {
          label: $localize`:@@admin.financialFlows:Flux financiers`,
          icon: 'fa-scale-balanced',
          menu: 'COMPTA',
          route: '/comptabilite',
          queryParams: { vue: 'FLUX' },
          hint: $localize`:@@admin.financialFlowsHint:Suivre les recettes, dépenses et échéanciers associés`,
        },
        {
          label: $localize`:@@admin.transactions:Opérations`,
          icon: 'fa-right-left',
          menu: 'TRANSACTION',
          route: '/operations',
          queryParams: { context: 'LISTE' },
          hint: $localize`:@@admin.transactionsHint:Consulter et rapprocher les opérations bancaires`,
        },
        {
          label: $localize`:@@admin.stock:Stocks`,
          icon: 'fa-boxes-stacked',
          menu: 'STOCK',
          route: '/stock',
          hint: $localize`:@@admin.stockHint:Gérer le catalogue matériel, les lieux, les achats et l’inventaire`,
        },
      ],
    },
    {
      title: $localize`:@@admin.communication.title:Communication`,
      subtitle: $localize`:@@admin.communication.subtitle:Envois, modèles et suivi des communications`,
      tiles: [
        {
          label: $localize`:@@admin.sendEmails:Envoyer des mails`,
          icon: 'fa-paper-plane',
          menu: 'ENVOIMAIL',
          route: '/envoi-mail',
          hint: $localize`:@@admin.sendEmailsHint:Préparer un message et sélectionner ses destinataires`,
        },
        {
          label: $localize`:@@admin.emailSettings:Configuration mails`,
          icon: 'fa-envelope-circle-check',
          menu: 'PROJETMAIL',
          route: '/projet-mail',
          hint: $localize`:@@admin.emailSettingsHint:Configurer les modèles utilisés par les mails automatiques`,
        },
        {
          label: $localize`:@@admin.emailTracking:Suivi des mails`,
          icon: 'fa-chart-line',
          menu: 'SUIVIMAIL',
          route: '/suivi-mails',
          hint: $localize`:@@admin.emailTrackingHint:Consulter l’historique des envois et les éventuelles erreurs`,
        },
      ],
    },
    {
      title: $localize`:@@admin.settings.title:Paramétrage`,
      subtitle: $localize`:@@admin.settings.subtitle:Référentiels et configuration stable du club`,
      tiles: [
        {
          label: $localize`:@@admin.project:Projet`,
          icon: 'fa-sliders',
          menu: 'PROJETINFO',
          route: '/admin-projet',
          hint: $localize`:@@admin.projectHint:Configurer les informations, comptes et paramètres du projet`,
        },
        {
          label: $localize`:@@admin.seasons:Saisons`,
          icon: 'fa-calendar',
          menu: 'SAISON',
          route: '/saison',
          hint: $localize`:@@admin.seasonsHint:Créer les saisons et définir la saison active`,
        },
        {
          label: $localize`:@@admin.locations:Lieux`,
          icon: 'fa-location-dot',
          menu: 'LIEU',
          route: '/lieu',
          hint: $localize`:@@admin.locationsHint:Référencer les salles, gymnases et lieux de stockage`,
        },
        {
          label: $localize`:@@admin.instructors:Professeurs`,
          icon: 'fa-person-chalkboard',
          menu: 'PROF',
          route: '/professeur',
          hint: $localize`:@@admin.instructorsHint:Référencer les encadrants intervenant dans le club`,
        },
        {
          label: $localize`:@@admin.bankAccounts:Comptes bancaires`,
          icon: 'fa-building-columns',
          menu: 'CB',
          route: '/compte-bancaire',
          hint: $localize`:@@admin.bankAccountsHint:Configurer les comptes utilisés par les opérations financières`,
        },
        {
          label: $localize`:@@admin.addinfoLists:Champs complémentaires`,
          icon: 'fa-table-list',
          menu: 'ADDINFO',
          route: '/addinfo-listes',
          hint: $localize`:@@admin.addinfoListsHint:Créer les champs personnalisés et administrer leurs listes de valeurs`,
        },
      ],
    },
    {
      title: $localize`:@@admin.support.title:Assistance`,
      subtitle: $localize`:@@admin.support.subtitle:Signaler rapidement un problème rencontré dans Assolutions`,
      tiles: [
        {
          label: $localize`:@@admin.reportBug:Signaler un bug`,
          icon: 'fa-bug',
          menu: 'JOURNAL_ERREURS',
          action: 'BUG_REPORT',
          hint: $localize`:@@admin.reportBugHint:Envoyer un mail de diagnostic avec le contexte technique utile`,
        },
      ],
    },
  ];

  constructor(
    public store: AppStore,
    private router: Router,
    private readonly route: ActivatedRoute,
    private saisonApi: SaisonApiService,
    private bugReportApi: BugReportApiService,
    private readonly setupApi: OnboardingApiService,
    private readonly authApi: AuthApiService,
  ) {}

  ngOnInit(): void {
    void this.initialize();
    this.route.queryParamMap.subscribe((params) => {
      if (params.get('signalerBug') === '1') {
        this.openBugReport();
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { signalerBug: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      }
    });
  }

  private async initialize(): Promise<void> {
    await Promise.all([this.loadSaisons(), this.loadReadiness()]);
  }

  async loadReadiness(): Promise<void> {
    if (!this.store.isAdmin() || this.readinessLoading) return;
    this.readinessLoading = true;
    this.readinessError = '';
    try {
      this.readiness = await this.setupApi.status();
      this.setupExpanded = !this.readiness.complete || !this.readiness.steps.mails || !this.readiness.steps.tarif || !this.readiness.project?.public || !this.readiness.steps.seance;
    } catch {
      this.readinessError = $localize`:@@setup.statusError:Impossible de vérifier la configuration du club.`;
    } finally { this.readinessLoading = false; }
  }

  get accountUrl(): string {
    const id = this.readiness?.project?.id ?? this.store.selectedProjectId();
    return id ? new URL('creer-compte?project_id=' + Number(id), document.baseURI).href : '';
  }

  async copyAccountUrl(): Promise<void> {
    if (!this.accountUrl) return;
    try {
      await navigator.clipboard.writeText(this.accountUrl);
      this.copied = true;
    } catch { this.copied = false; }
  }

  readonly setupItems: Array<{ key: keyof OnboardingStatus['steps']; label: string; hint: string; route: string; menu: MenuType; season?: boolean; optional?: boolean }> = [
      {key:'project', label:$localize`:@@setup.project:Informations du club`, hint:$localize`:@@setup.projectHint:Nom, activité et email de correspondance.`, route:'/admin-projet', menu:'PROJETINFO'},
      {key:'lieu', label:$localize`:@@setup.locations:Lieux de pratique`, hint:$localize`:@@setup.locationsHint:Nécessaires pour localiser les activités.`, route:'/lieu', menu:'LIEU'},
      {key:'saison', label:$localize`:@@setup.season:Saison active`, hint:$localize`:@@setup.seasonHint:Créer puis activer une saison pour organiser les activités et inscriptions.`, route:'/saison', menu:'SAISON'},
      {key:'groupe', label:$localize`:@@setup.groups:Groupes`, hint:$localize`:@@setup.groupsHint:Définir les équipes et activités accessibles aux adhérents.`, route:'/groupe', menu:'GROUPE', season:true},
      {key:'seance', label:$localize`:@@setup.sessions:Séances`, hint:$localize`:@@setup.sessionsHint:Programmer les activités et gérer les présences.`, route:'/seance', menu:'SEANCE', season:true},
      {key:'mails', label:$localize`:@@setup.mail:Modèles de mails`, hint:$localize`:@@setup.mailHint:Préparer les convocations, relances et confirmations.`, route:'/projet-mail', menu:'PROJETMAIL'},
      {key:'tarif', label:$localize`:@@setup.tariff:Tarifs d’inscription`, hint:$localize`:@@setup.tariffHint:Créer au moins une offre active avant d’ouvrir les inscriptions.`, route:'/inscription', menu:'INSCRIPTION', season:true},
      {key:'professeur', label:$localize`:@@setup.instructors:Encadrants`, hint:$localize`:@@setup.instructorsHint:Créer les personnes et comptes puis les référencer comme professeurs.`, route:'/professeur', menu:'PROF', optional:true},
      {key:'contrat', label:$localize`:@@setup.contracts:Contrats professeurs`, hint:$localize`:@@setup.contractsHint:Attribuer les droits et conditions d’intervention dans la saison active.`, route:'/contrat-prof', menu:'CONTRAT_PROF', season:true, optional:true},
      {key:'banque', label:$localize`:@@setup.bank:Comptes bancaires`, hint:$localize`:@@setup.bankHint:Nécessaires pour rattacher les tarifs aux comptes de recette et suivre les encaissements.`, route:'/compte-bancaire', menu:'CB', optional:true},
    ];

  openSetup(item: MenuAdminComponent['setupItems'][number]): void {
    if (item.season && !this.readiness?.steps.saison) return;
    if (item.season) this.store.setConsultationSaison(null);
    this.store.updateSelectedMenu(item.menu);
    const first = !this.readiness?.steps[item.key] && ['lieu','saison','groupe'].includes(item.key);
    void this.router.navigate([item.route], {queryParams: { ...(first ? {creation: '1', retour: '/menu-admin'} : {}) }});
  }

  async fillMailDefaults(): Promise<void> {
    if (this.savingDefaults) return;
    this.savingDefaults = true;
    this.readinessError = '';
    try { this.readiness = await this.setupApi.fillMailDefaults(); }
    catch { this.readinessError = $localize`:@@setup.mailError:Impossible de charger les modèles par défaut.`; }
    finally { this.savingDefaults = false; }
  }

  get registrationReady(): boolean {
    const s = this.readiness;
    return !!s?.complete && !!s.steps.tarif && !!s.steps.banque && !!s.steps.mails && !!s.project?.public && s.inscriptions_ouvertes;
  }

  isTileDisabled(tile: AdminTile): boolean {
    if (tile.disabled) return true;
    return !this.consultationSaisonId && !this.activeSaisonId && ['/adherent','/seance','/cours','/groupe','/calendrier','/inscription','/contrat-prof','/cra-admin','/envoi-mail','/codes-promo','/exigences-dossier'].includes(tile.route ?? '');
  }

  get activeSaisonId(): number | null {
    return Number(this.store.saison_active_reelle_id() ?? 0) || null;
  }

  get consultationSaisonId(): number | null {
    return Number(this.store.saison_consultation_id() ?? 0) || null;
  }

  get isConsultingActiveSeason(): boolean {
    return this.consultationSaisonId === this.activeSaisonId;
  }

  async loadSaisons(): Promise<void> {
    this.loadingSaisons = true;
    try {
      const saisons = await this.saisonApi.list();
      this.saisons = [...(saisons ?? [])].sort((a: any, b: any) =>
        String(b?.nom ?? b?.libelle ?? '').localeCompare(
          String(a?.nom ?? a?.libelle ?? ''),
        ),
      );

      const actualActive = this.saisons.find(s => s.active === true);
      if (Number(actualActive?.id ?? 0) !== Number(this.activeSaisonId ?? 0)) {
        const me = await this.authApi.me();
        this.store.setProjects(me.projects);
      }
      const requested = this.consultationSaisonId ?? this.activeSaisonId;
      this.selectedSaisonId = this.saisons.some(
        (saison: any) => Number(saison.id) === Number(requested),
      )
        ? Number(requested)
        : this.activeSaisonId;

      this.store.setConsultationSaison(
        this.selectedSaisonId === this.activeSaisonId
          ? null
          : this.selectedSaisonId,
      );
    } catch (error) {
      console.error('Chargement des saisons impossible', error);
    } finally {
      this.loadingSaisons = false;
    }
  }

  get activeSeasonLabel(): string {
    const season = this.saisons.find(s => Number(s.id) === Number(this.activeSaisonId));
    return season ? this.getSaisonLabel(season, false) : this.activeSaisonId ? '#' + this.activeSaisonId : $localize`Non définie`;
  }

  getSaisonLabel(saison: any, showActive = true): string {
    const fallback = $localize`:@@admin.seasonFallback:Saison #${saison?.id}:SEASON_ID:`;
    const label = saison?.nom ?? saison?.libelle ?? saison?.name ?? fallback;
    return showActive && Number(saison?.id) === this.activeSaisonId
      ? $localize`:@@admin.activeSeasonLabel:${label}:SEASON: — active`
      : label;
  }

  onSaisonChange(value: string | number | null): void {
    const saisonId = Number(value);
    this.selectedSaisonId = Number.isInteger(saisonId) && saisonId > 0
      ? saisonId
      : this.activeSaisonId;

    this.store.setConsultationSaison(
      this.selectedSaisonId === this.activeSaisonId
        ? null
        : this.selectedSaisonId,
    );
  }

  open(tile: AdminTile): void {
    if (tile.action === 'BUG_REPORT') {
      this.openBugReport();
      return;
    }

    if (!tile.route || this.isTileDisabled(tile)) return;
    this.store.updateSelectedMenu(tile.menu);
    this.router.navigate([tile.route], {
      queryParams: {
        ...(tile.queryParams ?? {}),
        saisonId: this.consultationSaisonId,
      },
    });
  }

  openBugReport(): void {
    this.bugReport = this.createEmptyBugReport();
    this.bugReport.screen = this.router.url;
    this.bugReportError = '';
    this.bugReportSuccess = '';
    this.bugReportOpen = true;
  }

  closeBugReport(): void {
    if (this.bugReportSending) return;
    this.bugReportOpen = false;
    this.bugReportError = '';
    this.bugReportSuccess = '';
  }

  async submitBugReport(): Promise<void> {
    const title = this.bugReport.title.trim();
    const description = this.bugReport.description.trim();

    this.bugReportError = '';
    this.bugReportSuccess = '';

    if (!title || !description) {
      this.bugReportError = $localize`:@@admin.reportBugRequired:Le titre et la description sont obligatoires.`;
      return;
    }

    const accountEmail = String(this.store.compte()?.login ?? '').trim();

    this.bugReportSending = true;
    try {
      await this.bugReportApi.send({
        title,
        description,
        screen: this.bugReport.screen.trim() || undefined,
        severity: this.bugReport.severity,
        steps: this.bugReport.steps.trim() || undefined,
        expected: this.bugReport.expected.trim() || undefined,
        actual: this.bugReport.actual.trim() || undefined,
        route: this.router.url,
        browser: window.navigator.userAgent,
        accountEmail: accountEmail || undefined,
      });

      this.bugReportSuccess = $localize`:@@admin.reportBugSuccess:Le signalement a bien été envoyé. Merci !`;
    } catch (error) {
      console.error('Envoi du signalement impossible', error);
      this.bugReportError = $localize`:@@admin.reportBugError:L’envoi du signalement a échoué. Réessaie dans quelques instants.`;
    } finally {
      this.bugReportSending = false;
    }
  }

  private createEmptyBugReport(): BugReportForm {
    return {
      title: '',
      description: '',
      screen: '',
      severity: 'NORMALE',
      steps: '',
      expected: '',
      actual: '',
    };
  }
}
