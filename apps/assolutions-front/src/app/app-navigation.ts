import { MenuType } from '../store/session.store';

export interface AppNavLink {
  label: string;
  icon: string;
  path: string;
  menu?: MenuType;
  queryParams?: Record<string, string | number>;
}
export interface AppNavGroup { id: string; label: string; icon: string; links: AppNavLink[]; }

/* Shared by the desktop dropdowns and the compact navigation. The route and
 * query parameters are the same in both variants. AuthGuard remains authoritative. */
export const ADMIN_NAVIGATION: AppNavGroup[] = [
  { id: 'season', label: $localize`Saison`, icon: 'fa-calendar-days', links: [
    { label: $localize`Adhérents`, icon: 'fa-users', path: '/adherent', menu: 'ADHERENT' },
    { label: $localize`Cours`, icon: 'fa-chalkboard-teacher', path: '/cours', menu: 'COURS' },
    { label: $localize`Séances`, icon: 'fa-clipboard-list', path: '/seance', menu: 'SEANCE' },
    { label: $localize`Calendriers Google`, icon: 'fa-calendar', path: '/calendrier' },
    { label: $localize`Groupes`, icon: 'fa-layer-group', path: '/groupe', menu: 'GROUPE' },
  ]},
  { id: 'registrations', label: $localize`Inscriptions`, icon: 'fa-id-card', links: [
    { label: $localize`Tarifs d'inscription`, icon: 'fa-tags', path: '/inscription', menu: 'INSCRIPTION' },
    { label: $localize`Suivi des inscriptions`, icon: 'fa-list-check', path: '/suivi-inscriptions', menu: 'TRACES_PAIEMENT' },
    { label: $localize`Codes promotionnels`, icon: 'fa-ticket', path: '/codes-promo', menu: 'INSCRIPTION' },
    { label: $localize`Exigences des dossiers`, icon: 'fa-folder-open', path: '/exigences-dossier', menu: 'EXIGENCE_DOSSIER' },
    { label: $localize`CRA professeurs`, icon: 'fa-clock', path: '/cra-admin', menu: 'CONTRAT_PROF' },
    { label: $localize`Contrats professeurs`, icon: 'fa-file-signature', path: '/contrat-prof', menu: 'CONTRAT_PROF' },
  ]},
  { id: 'finance', label: $localize`Finances`, icon: 'fa-chart-pie', links: [
    { label: $localize`Tableau finance`, icon: 'fa-chart-pie', path: '/comptabilite', menu: 'COMPTA', queryParams: { vue: 'DASHBOARD' } },
    { label: $localize`Budget`, icon: 'fa-chart-column', path: '/comptabilite', menu: 'COMPTA', queryParams: { vue: 'BUDGET' } },
    { label: $localize`Flux financiers`, icon: 'fa-money-bill-transfer', path: '/comptabilite', menu: 'COMPTA', queryParams: { vue: 'FLUX' } },
    { label: $localize`Opérations`, icon: 'fa-right-left', path: '/operations', menu: 'TRANSACTION', queryParams: { context: 'LISTE' } },
    { label: $localize`Stocks`, icon: 'fa-boxes-stacked', path: '/stock', menu: 'STOCK' },
  ]},
  { id: 'communications', label: $localize`Communication`, icon: 'fa-envelope', links: [
    { label: $localize`Envoyer des mails`, icon: 'fa-paper-plane', path: '/envoi-mail', menu: 'ENVOIMAIL' },
    { label: $localize`Configuration mails`, icon: 'fa-envelope-circle-check', path: '/projet-mail', menu: 'PROJETMAIL' },
    { label: $localize`Suivi des mails`, icon: 'fa-chart-line', path: '/suivi-mails', menu: 'SUIVIMAIL' },
  ]},
  { id: 'settings', label: $localize`Paramétrage`, icon: 'fa-gear', links: [
    { label: $localize`Projet`, icon: 'fa-diagram-project', path: '/admin-projet', menu: 'PROJETINFO' },
    { label: $localize`Saisons`, icon: 'fa-calendar', path: '/saison', menu: 'SAISON' },
    { label: $localize`Lieux`, icon: 'fa-location-dot', path: '/lieu', menu: 'LIEU' },
    { label: $localize`Professeurs`, icon: 'fa-person-chalkboard', path: '/professeur', menu: 'PROF' },
    { label: $localize`Comptes bancaires`, icon: 'fa-building-columns', path: '/compte-bancaire', menu: 'CB' },
    { label: $localize`Champs complémentaires`, icon: 'fa-table-list', path: '/addinfo-listes', menu: 'ADDINFO' },
  ]},
  { id: 'assistance', label: $localize`Assistance`, icon: 'fa-circle-question', links: [
    { label: $localize`Signaler un bug`, icon: 'fa-bug', path: '/menu-admin', menu: 'JOURNAL_ERREURS', queryParams: { signalerBug: 1 } },
  ]},
];
export const MEMBER_REGISTRATION: AppNavLink = { label: $localize`Inscription`, icon: 'fa-id-card', path: '/souscription', menu: 'PAIEMENT' };
export const PROFESSOR_NAVIGATION: AppNavLink[] = [
  { label: $localize`Adhérents`, icon: 'fa-users', path: '/adherent', menu: 'ADHERENT' },
  { label: $localize`Cours`, icon: 'fa-chalkboard-teacher', path: '/cours', menu: 'COURS' },
  { label: $localize`Séances`, icon: 'fa-clipboard-list', path: '/seance', menu: 'SEANCE' },
  { label: $localize`Groupes`, icon: 'fa-layer-group', path: '/groupe', menu: 'GROUPE' },
];

/* Screens still using their historical templates. The shared visual layer is
 * intentionally opt-in and does not change modern records or Super Admin. */
export const LEGACY_ADMIN_ROUTES = new Set([
  '/admin-projet', '/inscription', '/suivi-inscriptions', '/codes-promo',
  '/exigences-dossier', '/contrat-prof', '/stock', '/comptabilite',
  '/operations', '/envoi-mail', '/projet-mail', '/suivi-mails',
  '/professeur', '/compte-bancaire', '/addinfo-listes',
]);
