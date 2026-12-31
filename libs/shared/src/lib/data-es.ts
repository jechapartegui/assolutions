/** Data ES, Ministère chargé des Sports (Licence Ouverte Etalab 2.0).
 * Public, allow-listed equipment data only. No declarant or club personal data. */
export const DATA_ES_API = 'https://equipements.sports.gouv.fr/api/explore/v2.1/catalog/datasets/data-es/records';
export const DATA_ES_SOURCE = 'https://equipements.sports.gouv.fr/explore/assets/data-es/';
export const DATA_ES_ID_PATTERN = /^E[0-9]{1,8}I[0-9A-Z]{5,22}$/;
export const DATA_ES_PAGE_SIZE = 20;
export interface DataEsEquipment {
  equipment_id: string;
  installation_id: string;
  equipment_name: string;
  installation_name: string;
  equipment_type: string;
  address: { Street: string; PostCode: string; City: string; Country: string };
  commune_code: string;
  coordinates: { lat: number; lon: number } | null;
  indoor_outdoor: string;
  surface_type: string;
  length_m: number | null;
  width_m: number | null;
  height_m: number | null;
  area_m2: number | null;
  seats: number | null;
  changing_rooms: number | null;
  showers: boolean | null;
  toilets: boolean | null;
  free_access: boolean | null;
  out_of_service: boolean | null;
  accessibility: string;
  transport: string[];
  activities: string[];
  owner_type: string;
  updated_at: string | null;
  retrieved_at: string;
}
export interface DataEsPage { total: number; items: DataEsEquipment[]; offset: number }

const FIELDS = [
  'equip_numero','inst_numero','equip_nom','inst_nom','equip_type_name','inst_adresse','inst_cp','new_name','new_code',
  'equip_coordonnees','equip_nature','equip_sol','equip_long','equip_larg','equip_haut','equip_surf','equip_trib_nb','equip_vest_sport',
  'equip_douche','equip_sanit','equip_acc_libre','inst_hs_bool','equip_acces_handi_mobilite','inst_trans_type','aps_name','equip_prop_type','equip_maj_date',
].join(',');

export function isDataEsId(value: unknown): value is string {
  return typeof value === 'string' && DATA_ES_ID_PATTERN.test(value);
}
function text(value: unknown, max = 500): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}
function number(value: unknown): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
function bool(value: unknown): boolean | null {
  if (value === true || value === false) return value;
  const s = text(value).toLowerCase();
  if (s === 'true' || s === 'oui') return true;
  if (s === 'false' || s === 'non') return false;
  return null;
}
function strings(value: unknown): string[] {
  if (typeof value === 'string' && value.startsWith('[')) {
    try { value = JSON.parse(value); } catch { return []; }
  }
  if (typeof value === 'string') value = value.split(',');
  return Array.isArray(value) ? [...new Set(value.map(v => text(v, 150)).filter(Boolean))].slice(0, 40) : [];
}
export function normalizeDataEsRecord(value: unknown, now = new Date()): DataEsEquipment | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const r = value as Record<string, unknown>;
  if (!isDataEsId(r['equip_numero'])) return null;
  const installation = text(r['inst_numero'], 32);
  const city = text(r['new_name'], 100);
  if (!installation || !city) return null;
  const equipment = text(r['equip_nom'], 255);
  const name = text(r['inst_nom'], 255);
  if (!equipment && !name) return null;
  const coords = r['equip_coordonnees'] as { lat?: unknown; lon?: unknown } | null;
  const lat = coords?.lat, lon = coords?.lon;
  const coordinates = typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) &&
    Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
  const updated = text(r['equip_maj_date'], 10);
  return {
    equipment_id: r['equip_numero'], installation_id: installation, equipment_name: equipment,
    installation_name: name, equipment_type: text(r['equip_type_name'], 200),
    address: { Street: text(r['inst_adresse'], 255), PostCode: text(r['inst_cp'], 20), City: city, Country: 'France' },
    commune_code: text(r['new_code'], 10), coordinates,
    indoor_outdoor: text(r['equip_nature']), surface_type: text(r['equip_sol']),
    length_m: number(r['equip_long']), width_m: number(r['equip_larg']), height_m: number(r['equip_haut']), area_m2: number(r['equip_surf']),
    seats: number(r['equip_trib_nb']), changing_rooms: number(r['equip_vest_sport']),
    showers: bool(r['equip_douche']), toilets: bool(r['equip_sanit']), free_access: bool(r['equip_acc_libre']),
    out_of_service: bool(r['inst_hs_bool']), accessibility: text(r['equip_acces_handi_mobilite']),
    transport: strings(r['inst_trans_type']), activities: strings(r['aps_name']), owner_type: text(r['equip_prop_type']),
    updated_at: /^\d{4}-\d{2}-\d{2}$/.test(updated) ? updated : null, retrieved_at: now.toISOString(),
  };
}

export function dataEsName(item: DataEsEquipment): string {
  const installation = item.installation_name;
  const equipment = item.equipment_name;
  return (equipment && installation && equipment.toLowerCase() !== installation.toLowerCase()
    ? equipment + ' – ' + installation : equipment || installation).slice(0, 255);
}
export function dataEsAddress(item: DataEsEquipment): string {
  return [item.address.Street, [item.address.PostCode, item.address.City].filter(Boolean).join(' '), item.address.Country].filter(Boolean).join(', ');
}
function cleanSearch(value: string): string {
  return value.normalize('NFKC').replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/\s+/g,' ').trim().slice(0,80);
}
export function dataEsSearchUrl(query: string, commune: string, offset = 0): URL | null {
  const q = cleanSearch(query), city = cleanSearch(commune);
  if (q.length < 3 && city.length < 3) return null;
  const clauses: string[] = [];
  if (q.length >= 3) {
    const term = JSON.stringify(q);
    clauses.push('(search(inst_nom,' + term + ') OR search(equip_nom,' + term + ') OR search(equip_type_name,' + term + '))');
  }
  if (city.length >= 3) {
    const term = JSON.stringify(city);
    clauses.push(/^\d{5}$/.test(city) ? '(inst_cp=' + term + ' OR new_code=' + term + ')' : 'search(new_name,' + term + ')');
  }
  const url = new URL(DATA_ES_API);
  url.search = new URLSearchParams({select:FIELDS, where:clauses.join(' AND '),
    order_by:'inst_nom ASC,equip_nom ASC,equip_numero ASC', limit:String(DATA_ES_PAGE_SIZE),
    offset:String(Math.max(0, Math.min(1000, Math.floor(Number.isFinite(offset) ? offset : 0))))}).toString();
  return url;
}
export function dataEsRecordUrl(id: string): URL {
  if (!isDataEsId(id)) throw new Error('DATA_ES_ID_INVALID');
  const url = new URL(DATA_ES_API);
  url.search = new URLSearchParams({select:FIELDS, where:'equip_numero=' + JSON.stringify(id), limit:'1'}).toString();
  return url;
}
async function requestDataEs(url: URL, signal: AbortSignal, request: typeof fetch): Promise<{total: number; items: DataEsEquipment[]}> {
  const response = await request(url.toString(), { signal, credentials:'omit', referrerPolicy:'no-referrer', redirect:'error', cache:'no-store' });
  if (!response.ok) throw new Error('DATA_ES_UNAVAILABLE');
  const body: unknown = await response.json();
  if (!body || typeof body !== 'object' || !('results' in body) || !Array.isArray(body.results)) throw new Error('DATA_ES_UNAVAILABLE');
  const items = body.results.map(v => normalizeDataEsRecord(v)).filter((v): v is DataEsEquipment => v !== null);
  const total = 'total_count' in body ? number(body.total_count) : null;
  return {total: total ?? items.length, items};
}
export async function searchDataEs(query: string, commune: string, offset: number, signal: AbortSignal, request: typeof fetch = fetch): Promise<DataEsPage> {
  const url = dataEsSearchUrl(query, commune, offset);
  if (!url) return {total:0, items:[], offset:0};
  const page = await requestDataEs(url, signal, request);
  return {...page, offset: Number(url.searchParams.get('offset'))};
}
export async function getDataEsEquipment(id: string, signal: AbortSignal, request: typeof fetch = fetch): Promise<DataEsEquipment | null> {
  const result = await requestDataEs(dataEsRecordUrl(id), signal, request);
  return result.items.find(item => item.equipment_id === id) ?? null;
}
