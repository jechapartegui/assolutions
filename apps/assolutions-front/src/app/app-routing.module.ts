import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import type { AppMode } from '@shared/lib/compte.interface';

import { AuthGuard } from './auth.guard';
import { LoginComponent } from './login/login.component';
import { MenuComponent } from './menu/menu.component';
import { AdherentComponent } from './adherent/main/adherent.component';
import { SeanceComponent } from './seance/seance.component';
import { CalendrierComponent } from './calendrier/calendrier.component';
import { MesCalendriersComponent } from './mes-calendriers/mes-calendriers.component';
import { CoursComponent } from './cours/cours.component';
import { MaSeanceComponent } from './ma-seance/ma-seance.component';
import { ShortLinkRedirectComponent } from './short-link-redirect/short-link-redirect.component';
import { GroupeComponent } from './groupe/groupe.component';
import { DashboardComponent } from './tdb/dashboard.component';
import { MenuAdminComponent } from './menu-admin/menu-admin.component';
import { AdminProjectComponent } from './admin-project/admin-project.component';
import { AddinfoListAdminComponent } from './addinfo-list-admin/addinfo-list-admin.component';
import { LieuComponent } from './lieu/lieu.component';
import { SaisonComponent } from './saison/saison.component';
import { CompteBancaireComponent } from './compte-bancaire/compte-bancaire.component';
import { ContratProfComponent } from './contrat-prof/contrat-prof.component';
import { ProfesseurComponent } from './professeur/professeur.component';
import { ProjetMailComponent } from './projet-mail/projet-mail.component';
import { EnvoiMailComponent } from './envoi-mail/envoi-mail.component';
import { MailRecordMonitorComponent } from './mail-record-monitor/mail-record-monitor.component';
import { SouscriptionMonitorComponent } from './souscription-monitor/souscription-monitor.component';
import { StockComponent } from './stock/stock.component';
import { ComptabiliteComponent } from './comptabilite/comptabilite.component';
import { OperationsComponent } from './operations/operations.component';
import { InscriptionComponent } from './inscription/inscription.component';
import { SouscriptionTunnelComponent } from './souscription/souscription-tunnel.component';
import { CodePromoComponent } from './code-promo/code-promo.component';
import { ExigenceDossierComponent } from './exigence-dossier/exigence-dossier.component';
import { HelpComponent } from './help/help.component';
import { CraComponent } from './cra/cra.component';
import { CraAdminComponent } from './cra-admin/cra-admin.component';

const APPLI_ONLY = { auth: { modes: ['APPLI'] as AppMode[] } };
const ADMIN_ONLY = { auth: { modes: ['ADMIN'] as AppMode[] } };
const LOGGED_ANY = { auth: {} };

const routes: Routes = [
  { path: 'super-admin', loadComponent: () => import('./super-admin/super-admin.component').then(m => m.SuperAdminComponent) },
  { path: '', redirectTo: 'menu', pathMatch: 'full' },
  { path: 'public', loadComponent: () => import('./public-landing/public-landing.component').then(m => m.PublicLandingComponent) },
  { path: 'demarrer', loadComponent: () => import('./public-landing/public-landing.component').then(m => m.PublicLandingComponent) },
  { path: 'projets-publics', loadComponent: () => import('./projets-publics/projets-publics.component').then(m => m.ProjetsPublicsComponent) },
  { path: 'login', component: LoginComponent },
  { path: 'creer-compte', loadComponent: () => import('./creer-compte/creer-compte.component').then(m => m.CreerCompteComponent) },
  { path: 'onboarding', redirectTo: 'menu-admin', pathMatch: 'full' },
  { path: 'menu', component: MenuComponent, canActivate: [AuthGuard], data: APPLI_ONLY },
  { path: 'mon-compte', loadComponent: () => import('./mon-compte/mon-compte.component').then(m => m.MonCompteComponent), canActivate: [AuthGuard], data: APPLI_ONLY },
  { path: 'souscription/retour', component: SouscriptionTunnelComponent, canActivate: [AuthGuard], data: LOGGED_ANY },
  { path: 'souscription', component: SouscriptionTunnelComponent, canActivate: [AuthGuard], data: LOGGED_ANY },
  { path: 'cours', component: CoursComponent, canActivate: [AuthGuard], data: { auth: { requireProf: true } } },
  { path: 'seance', component: SeanceComponent, canActivate: [AuthGuard], data: { auth: { requireProf: true } } },
  { path: 'calendrier', component: CalendrierComponent, canActivate: [AuthGuard], data: { auth: { requireProf: true } } },
  { path: 'mes-calendriers', component: MesCalendriersComponent, canActivate: [AuthGuard], data: LOGGED_ANY },
  { path: 'ma-seance', component: MaSeanceComponent, canActivate: [AuthGuard], data: LOGGED_ANY },
  { path: 'adherent', component: AdherentComponent, canActivate: [AuthGuard], data: LOGGED_ANY },
  { path: 'groupe', component: GroupeComponent, canActivate: [AuthGuard], data: LOGGED_ANY },
  { path: 'aide', component: HelpComponent, canActivate: [AuthGuard], data: LOGGED_ANY },
  { path: 's/:slug', component: ShortLinkRedirectComponent },
  { path: 's/:code/:answer', component: ShortLinkRedirectComponent },
  { path: 'tdb', component: DashboardComponent, canActivate: [AuthGuard], data: LOGGED_ANY },
  { path: 'cra', component: CraComponent, canActivate: [AuthGuard], data: { auth: { requireProf: true } } },
  { path: 'cra-admin', component: CraAdminComponent, canActivate: [AuthGuard], data: ADMIN_ONLY },
  { path: 'menu-admin', component: MenuAdminComponent, canActivate: [AuthGuard], data: ADMIN_ONLY },
  { path: 'admin-projet', component: AdminProjectComponent, canActivate: [AuthGuard], data: ADMIN_ONLY },
  { path: 'addinfo-listes', component: AddinfoListAdminComponent, canActivate: [AuthGuard], data: ADMIN_ONLY },
  { path: 'lieu', component: LieuComponent, canActivate: [AuthGuard], data: ADMIN_ONLY },
  { path: 'saison', component: SaisonComponent, canActivate: [AuthGuard], data: ADMIN_ONLY },
  { path: 'compte-bancaire', component: CompteBancaireComponent, canActivate: [AuthGuard], data: ADMIN_ONLY },
  { path: 'contrat-prof', component: ContratProfComponent, canActivate: [AuthGuard], data: ADMIN_ONLY },
  { path: 'professeur', component: ProfesseurComponent, canActivate: [AuthGuard], data: ADMIN_ONLY },
  { path: 'projet-mail', component: ProjetMailComponent, canActivate: [AuthGuard], data: ADMIN_ONLY },
  { path: 'envoi-mail', component: EnvoiMailComponent, canActivate: [AuthGuard], data: ADMIN_ONLY },
  { path: 'suivi-mails', component: MailRecordMonitorComponent, canActivate: [AuthGuard], data: ADMIN_ONLY },
  { path: 'suivi-inscriptions', component: SouscriptionMonitorComponent, canActivate: [AuthGuard], data: ADMIN_ONLY },
  { path: 'stock', component: StockComponent, canActivate: [AuthGuard], data: ADMIN_ONLY },
  { path: 'inscription', component: InscriptionComponent, canActivate: [AuthGuard], data: ADMIN_ONLY },
  { path: 'codes-promo', component: CodePromoComponent, canActivate: [AuthGuard], data: ADMIN_ONLY },
  { path: 'exigences-dossier', component: ExigenceDossierComponent, canActivate: [AuthGuard], data: ADMIN_ONLY },
  { path: 'comptabilite', component: ComptabiliteComponent, canActivate: [AuthGuard] },
  { path: 'operations', component: OperationsComponent, canActivate: [AuthGuard] },
  { path: '**', redirectTo: 'login' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule],
})
export class AppRoutingModule {}
