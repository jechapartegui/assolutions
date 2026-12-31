// lieu.interface.ts
import type { DataEsEquipment } from './data-es';
import { Adresse } from './adresse.interface'; // adapte le chemin

export interface Lieu {
  id: number;
  project_id: number;
  nom: string;
  adresse: string;     // en back c'est string
  public?: boolean;
  data_es_id?: string | null;
  data_es?: DataEsEquipment | null;
}

// VM: même modèle, sans project_id, et adresse typée Adresse
export type Lieu_VM = Omit<Lieu, 'project_id' | 'adresse'> & {
  adresse: Adresse;
};

// ---- Mappers ----

// ⚠️ adapte ici selon le format réel de "adresse" (JSON string vs texte libre)
export function parseAdresse(adresseRaw: string): Adresse {
  // Cas 1: string JSON {"..."} -> parse
  if (adresseRaw?.trim()?.startsWith('{')) {
    try {
      const obj = JSON.parse(adresseRaw);
      const parsed = Object.assign(new Adresse(), obj);
      if (!parsed.Street && typeof obj?.raw === 'string') parsed.Street = obj.raw;
      return parsed;
    } catch {
      // si le JSON est invalide, on retombe sur un fallback
      return new Adresse();
    }
  }

  // Cas 2: texte libre -> tu peux choisir comment tu le ranges
  const adr = new Adresse();
  // Exemple minimal : tu stockes tout dans une propriété "raw" si tu en as une
  // (sinon remplace par la/les propriétés existantes)
  adr.Street = adresseRaw ?? '';
  (adr as any).raw = adresseRaw;
  return adr;
}

export function mapLieuToVM(lieu: Lieu): Lieu_VM {
  return {
    id: lieu.id,
    nom: lieu.nom,
    public: lieu.public,
    data_es_id: lieu.data_es_id,
    data_es: lieu.data_es,
    adresse: parseAdresse(lieu.adresse),
  };
}

export function mapLieuxToVM(lieux: Lieu[]): Lieu_VM[] {
  return lieux.map(mapLieuToVM);
}
export type CreateLieuDto = Omit<Lieu, 'id' | 'project_id' | 'data_es'>;
export type UpdateLieuDto = Partial<Omit<Lieu, 'id' | 'project_id' | 'data_es'>>;
