import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { DataEsEquipment, getDataEsEquipment, isDataEsId } from '@shared/lib/data-es';

/** Bounded server cache for authoritative lookups by national ID. No club data. */
const cache = new Map<string, { expires: number; equipment: DataEsEquipment }>();
const TTL_MS = 5 * 60 * 1000;
const MAX_ENTRIES = 256;
export async function resolveDataEsReference(id: string, refresh = false): Promise<DataEsEquipment> {
  if (!isDataEsId(id)) throw new BadRequestException({ code: 'DATA_ES_ID_INVALID', message: 'Référence Data ES invalide.' });
  const found = cache.get(id);
  if (!refresh && found && found.expires > Date.now()) return found.equipment;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  let equipment: DataEsEquipment | null;
  try {
    equipment = await getDataEsEquipment(id, controller.signal);
  } catch {
    throw new ServiceUnavailableException({ code: 'DATA_ES_UNAVAILABLE', message: 'Data ES indisponible. Réessayez ou enregistrez le lieu manuellement.' });
  } finally { clearTimeout(timeout); }
  if (!equipment) {
    cache.delete(id);
    throw new BadRequestException({ code: 'DATA_ES_NOT_FOUND', message: 'Équipement non retrouvé dans Data ES. Le lieu local peut être conservé.' });
  }
  cache.delete(id);
  if (cache.size >= MAX_ENTRIES) {
    const first = cache.keys().next().value;
    if (first !== undefined) cache.delete(first);
  }
  cache.set(id, { expires: Date.now() + TTL_MS, equipment });
  return equipment;
}
