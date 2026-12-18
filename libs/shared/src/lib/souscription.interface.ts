import { TypeLicence } from './exigence-dossier.interface';

export type SouscriptionStatut =
  | 'BROUILLON'
  | 'EN_ATTENTE_PAIEMENT'
  | 'PAYEE'
  | 'FINALISEE'
  | 'ANNULEE'
  | 'ERREUR';

export type SouscriptionLigneStatut =
  | 'BROUILLON'
  | 'PAYEE'
  | 'ACTIVE'
  | 'ANNULEE';

export type CodePromoTypeRemise = 'POURCENTAGE' | 'MONTANT';

export interface SouscriptionGroupeOption {
  id: number;
  nom: string;
  visible: boolean;
  eligible: boolean;
  complet: boolean;
  raison_indisponibilite?: string | null;
  critere_eligibilite?: string | null;
  nb_actifs: number;
  limit_nb?: number | null;
}

export interface SouscriptionTarifOption {
  id: number;
  nom: string;
  prix_centimes: number;
  paiement_plusieurs_fois: number;
  reinscription: boolean;
  general: boolean;
  groupe_ids: number[];
  eligible: boolean;
  raison_indisponibilite?: string | null;
}

export interface SouscriptionPersonneContexte {
  id: number;
  first_name: string;
  last_name: string;
  nickname?: string | null;
  date_naissance: string;
  address: string;
  pays: string;
  email?: string | null;
  telephone?: string | null;
  age_civil: number;
  reinscription: boolean;
  inscription_active: boolean;
  photo_presente: boolean;
  informations_completes: boolean;
  champs_manquants: string[];
  groupes_precedents: string[];
  groupes: SouscriptionGroupeOption[];
  tarifs: SouscriptionTarifOption[];
}

export interface SouscriptionContexte {
  mode_paiement?: 'HELLOASSO' | 'MANUEL';
  contact_paiement?: string | null;
  dossier_paiement_manuel?: number | null;
  saison: {
    id: number;
    nom: string;
    date_debut: string;
    date_fin: string;
    saison_precedente?: number | null;
  };
  personnes: SouscriptionPersonneContexte[];
  brouillon?: SouscriptionView | null;
}

export interface SouscriptionPersonneChoixDto {
  personne_id: number;
  groupe_ids: number[];
  tarif_inscription_id: number;
  type_licence: TypeLicence;
}

export interface SouscriptionPayeurDto {
  personne_id?: number | null;
  first_name: string;
  last_name: string;
  email: string;
}

export interface SaveSouscriptionDto {
  saison_id: number;
  payeur: SouscriptionPayeurDto;
  nb_echeances: number;
  code_promo?: string | null;
  personnes: SouscriptionPersonneChoixDto[];
}

export interface AdminSaveSouscriptionDto extends SaveSouscriptionDto {
  compte_id: number;
}

export interface CompleteSouscriptionPersonneDto {
  first_name: string;
  last_name: string;
  date_naissance: string;
  address: string;
  pays: string;
  email: string;
  telephone: string;
}

export interface SouscriptionPersonneView {
  id: number;
  personne_id: number;
  personne_nom: string;
  tarif_inscription_id: number;
  tarif_nom: string;
  groupe_ids: number[];
  groupes_noms: string[];
  prix_initial_centimes: number;
  remise_centimes: number;
  prix_final_centimes: number;
  statut: SouscriptionLigneStatut;
  type_licence: TypeLicence;
  dossier_complet: boolean;
  inscription_saison_id?: number | null;
}

export interface SouscriptionView {
  id: number;
  project_id: number;
  saison_id: number;
  compte_id: number;
  payeur_personne_id?: number | null;
  payeur_prenom: string;
  payeur_nom: string;
  payeur_email: string;
  statut: SouscriptionStatut;
  montant_initial_centimes: number;
  montant_remise_centimes: number;
  montant_total_centimes: number;
  nb_echeances: number;
  code_promo_id?: number | null;
  code_promo_applique?: string | null;
  helloasso_checkout_intent_id?: number | null;
  helloasso_order_id?: number | null;
  helloasso_redirect_url?: string | null;
  helloasso_payment_state?: string | null;
  created_at: string | Date;
  updated_at?: string | Date | null;
  paid_at?: string | Date | null;
  finalized_at?: string | Date | null;
  personnes: SouscriptionPersonneView[];
}

export interface SouscriptionCheckoutResponse {
  souscription: SouscriptionView;
  redirectUrl: string | null;
}

export interface SouscriptionConfirmationResponse {
  souscription: SouscriptionView;
  paiement_confirme: boolean;
  message: string;
}

export interface CodePromoValidationView {
  valide: boolean;
  code?: string | null;
  libelle?: string | null;
  montant_remise_centimes: number;
  message?: string | null;
}

export interface CodePromo {
  id: number;
  project_id: number;
  saison_id: number;
  code: string;
  libelle: string;
  type_remise: CodePromoTypeRemise;
  valeur: number;
  montant_min_centimes?: number | null;
  max_remise_centimes?: number | null;
  date_debut?: string | null;
  date_fin?: string | null;
  limit_nb?: number | null;
  actif: boolean;
  tarif_ids: number[];
  created_at?: string | Date;
  updated_at?: string | Date | null;
}

export interface SaveCodePromoDto {
  saison_id: number;
  code: string;
  libelle: string;
  type_remise: CodePromoTypeRemise;
  valeur: number;
  montant_min_centimes?: number | null;
  max_remise_centimes?: number | null;
  date_debut?: string | null;
  date_fin?: string | null;
  limit_nb?: number | null;
  actif: boolean;
  tarif_ids: number[];
}
