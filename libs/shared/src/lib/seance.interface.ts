import { parseDateInput } from './date-input';
import { corelistobject } from "./corelistobject.interface";
import { Cours_VM } from "./cours.interface";
import { Groupe } from "./groupes.interface";
import { Lieu_VM } from "./lieu.interface";
import { PersonneLight_VM, ProfLight_VM } from "./personne.interface";

export interface Seance {
  id: number;
  seance_id: number;
  project_id: number;

  saison_id: number;
  calendrier_id?: number | null;

  cours?: number | null;
  label?: string | null;

  type_seance: string;
  date_seance: string;
  heure_debut: string;
  duree_seance: number;
  heure_fin?: string;
  lieu_id: number;
  statut: string;

  age_minimum?: number | null;
  age_maximum?: number | null;

  place_maximum?: number | null;

  essai_possible?: boolean;
  nb_essai_possible?: number | null;

  info_seance?: string | null;

  convocation_nominative?: boolean;
  afficher_present?: boolean;

  appointment?: string | null;

  est_limite_age_minimum?: boolean;
  est_limite_age_maximum?: boolean;
  est_place_maximum?: boolean;
}

export type CreateSeanceDto = Omit<Seance, 'id' | 'project_id'>;
export type UpdateSeanceDto = Partial<Omit<Seance, 'id' | 'project_id'>>;

export interface MesSeances_VM {
  seance: Seance_VM;
  accesInscription?: boolean;
  /** true si la séance appartient à au moins un groupe actuel de l'adhérent. */
  dansGroupeAdherent?: boolean;
  /** true pour une vraie séance d'essai proposée à une personne hors club. */
  essaiDisponible?: boolean;
  /** Groupes liés à la séance, utilisés par le filtre du menu. */
  groupeIds?: number[];
  groupeNoms?: string[];
  statutInscription?: 'présent' | 'absent' | 'convoqué' | 'essai';
  statutPrésence?: 'présent' | 'absent';
}

export interface AdherentSeance_VM {
  personne: PersonneLight_VM;
  mes_seances: MesSeances_VM[];
}

export class Seance_VM extends corelistobject {
  saison_id: number = 0;
  calendrier_id: number | null = null;
  cours: number = 0;
  type_seance: 'ENTRAINEMENT' | 'MATCH' | 'SORTIE' | 'EVENEMENT';
  date_seance: Date = new Date();
  heure_debut: string = "11:00";
  duree_seance: number = 0;
  heure_fin: string = calculerHeureFin(this.heure_debut, this.duree_seance);
  lieu_id: number = 0;
  statut: 'prévue' | 'réalisée' | 'annulée' = 'prévue';
  age_minimum: number | null = null;
  age_maximum: number | null = null;
  place_maximum: number | null = null;
  essai_possible: boolean = false;
  nb_essai_possible: number | null;
  info_seance: string = "";
  convocation_nominative: boolean = false;
  afficher_present: boolean = false;
  rdv: string = "";
  est_limite_age_minimum: boolean = false;
  est_limite_age_maximum: boolean = false;
  est_place_maximum: boolean = false;

  lieu_nom?: string;
  cours_nom?: string;

  seanceProfesseurs: ProfLight_VM[] = [];

  groupes: Groupe[] = [];
}

export enum StatutSeance {
  prévue = 'prévue', réalisée = 'réalisée', annulée = 'annulée'
}

export class SeanceProfesseur_VM {
  id: number;
  seance_id: number;
  personne: PersonneLight_VM;
  statut: 'prévue' | 'réalisée' | 'annulée';
  minutes: number;
  cout: number;
  info: string;
}

/** Convention de stockage : minuit + 1440 minutes = une journée civile.
 * Aucune colonne ni information supplémentaire ne doit être persistée.
 */
export function estJourneeEntiere(seance: { heure_debut?: string | null; duree_seance?: number | null } | null | undefined): boolean {
  return /^0{1,2}:00(?::00)?$/.test(String(seance?.heure_debut ?? '').trim()) &&
    Number(seance?.duree_seance) === 1440;
}

/** L'amplitude calendaire d'une journée entière n'est pas une prestation de 24h. */
export function minutesEncadrementParDefaut(seance: { heure_debut?: string | null; duree_seance?: number | null }): number {
  return estJourneeEntiere(seance) ? 0 : Number(seance.duree_seance ?? 0);
}

export function calculerHeureFin(heureDebut: string, dureeMinutes: number): string {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(heureDebut ?? ''));
  if (!match || dureeMinutes == null || String(dureeMinutes).trim() === '') return '';
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const duration = Number(dureeMinutes);
  if (hours > 23 || minutes > 59 || !Number.isInteger(duration) || duration < 0) return '';
  const total = (hours * 60 + minutes + duration) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

type SeanceProfLinkRow = { seance_id: number; contrat_id: number };

function toBool(v: any): boolean {
  return v === true;
}

function toDate(dateStr: string | null | undefined): Date {
  if (!dateStr) return new Date();
  const d = parseDateInput(dateStr.slice(0, 10)) ?? new Date(dateStr);
  return isNaN(d.getTime()) ? new Date() : d;
}

export function mapSeanceToVM(
  s: Seance,
  ctx: {
    lieuxById: Map<number, Lieu_VM>;
    coursById: Map<number, Cours_VM>;
    profsByContratId: Map<number, ProfLight_VM>;
    contratsBySeanceId: Map<number, number[]>;
  }
): Seance_VM {
  const vm = new Seance_VM();

  vm.id = s.seance_id ?? 0;
  vm.nom = (s.label ?? '').toString();

  vm.saison_id = s.saison_id ?? 0;
  vm.calendrier_id = s.calendrier_id ?? null;
  vm.cours = s.cours ?? 0;

  vm.type_seance = s.type_seance as any;
  vm.date_seance = toDate(s.date_seance);
  vm.heure_debut = s.heure_debut ?? '11:00';
  vm.duree_seance = s.duree_seance ?? 0;
  vm.heure_fin = calculerHeureFin(vm.heure_debut, vm.duree_seance);

  vm.lieu_id = s.lieu_id ?? 0;
  vm.statut = (s.statut as any) ?? 'prévue';

  vm.age_minimum = s.age_minimum ?? null;
  vm.age_maximum = s.age_maximum ?? null;
  vm.place_maximum = s.place_maximum ?? null;

  vm.essai_possible = toBool(s.essai_possible);
  vm.nb_essai_possible = s.nb_essai_possible ?? null;

  vm.info_seance = (s.info_seance ?? '') as string;
  vm.convocation_nominative = toBool(s.convocation_nominative);
  vm.afficher_present = toBool(s.afficher_present);

  vm.rdv = (s.appointment ?? '') as string;

  // Une borne d'âge non nulle est toujours une limite réelle. Les anciens
  // booléens sont conservés en base pour compatibilité mais ne pilotent plus le VM.
  vm.est_limite_age_minimum = vm.age_minimum !== null;
  vm.est_limite_age_maximum = vm.age_maximum !== null;

  vm.est_place_maximum =
    s.est_place_maximum !== undefined ? !!s.est_place_maximum : vm.place_maximum !== null;

  vm.lieu_nom = ctx.lieuxById.get(vm.lieu_id)?.nom;
  vm.cours_nom = ctx.coursById.get(vm.cours)?.nom ?? s.label ?? '';

  const contratIds = ctx.contratsBySeanceId.get(vm.id) ?? [];
  vm.seanceProfesseurs = contratIds
    .map(cid => ctx.profsByContratId.get(cid))
    .filter((p): p is ProfLight_VM => !!p);

  vm.groupes = [];

  return vm;
}

export function mapSeanceListToVM(
  seances: Seance[],
  ctx: {
    lieuxById: Map<number, Lieu_VM>;
    coursById: Map<number, Cours_VM>;
    profsByContratId: Map<number, ProfLight_VM>;
    contratsBySeanceId: Map<number, number[]>;
  }
): Seance_VM[] {
  return seances.map(s => mapSeanceToVM(s, ctx));
}
