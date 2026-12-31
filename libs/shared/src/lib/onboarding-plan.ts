import { isDataEsId } from './data-es';
/** Public bootstrap options. The same validation is used before sending and on the server. */
export const DEFAULT_PROJECT_COLOR = '#087c72';
export type BootstrapLanguage = 'fr' | 'en';

export interface BootstrapAddress {
  Street: string;
  PostCode?: string;
  City: string;
  Country: string;
}
export interface BootstrapSeason {
  name: string;
  start: string;
  end: string;
  group_name?: string;
}
export interface BootstrapVenue {
  name: string;
  address: string;
  data_es_id?: string;
}
export interface BootstrapClubOptions {
  lang?: BootstrapLanguage;
  couleur?: string;
  adresse?: BootstrapAddress;
  season?: BootstrapSeason;
  venue?: BootstrapVenue;
}

export type NormalizedBootstrapOptions = {
  lang: BootstrapLanguage;
  couleur: string;
  adresse: Required<BootstrapAddress> | null;
  season: (Required<Omit<BootstrapSeason, 'group_name'>> & { group_name: string | null }) | null;
  venue: BootstrapVenue | null;
};

export function validProjectColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

export function projectAccent(value: unknown): string {
  return validProjectColor(value) ? value.toLowerCase() : DEFAULT_PROJECT_COLOR;
}

export function isFrenchCountry(value: unknown): boolean {
  return typeof value === 'string' && /^(fr|fra|france)$/i.test(value.trim());
}

function clean(value: unknown, max: number, error: string, required = true): string {
  if (value == null && !required) return '';
  if (typeof value !== 'string') throw new Error(error);
  const trimmed = value.trim();
  if (trimmed.length > max || (required && !trimmed)) throw new Error(error);
  return trimmed;
}

function isCivilDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1000 || year > 9999) return false;
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function normalizeBootstrapOptions(input: BootstrapClubOptions): NormalizedBootstrapOptions {
  const lang = input.lang ?? 'fr';
  if (lang !== 'fr' && lang !== 'en') throw new Error('ONBOARDING_LANGUAGE_INVALID');
  const couleur = input.couleur ?? DEFAULT_PROJECT_COLOR;
  if (!validProjectColor(couleur)) throw new Error('ONBOARDING_COLOR_INVALID');

  let adresse: NormalizedBootstrapOptions['adresse'] = null;
  if (input.adresse != null) {
    const error = 'ONBOARDING_ADDRESS_INVALID';
    const { Street, PostCode, City, Country } = input.adresse;
    adresse = {
      Street: clean(Street, 255, error),
      PostCode: clean(PostCode, 20, error, false),
      City: clean(City, 100, error),
      Country: clean(Country, 100, error),
    };
    if (isFrenchCountry(adresse.Country) && !/^\d{5}$/.test(adresse.PostCode)) throw new Error(error);
  }

  let season: NormalizedBootstrapOptions['season'] = null;
  if (input.season != null) {
    const { name, start, end, group_name } = input.season;
    const error = 'ONBOARDING_SEASON_INVALID';
    if (!isCivilDate(start) || !isCivilDate(end) || start > end) throw new Error(error);
    season = {
      name: clean(name, 10, error),
      start,
      end,
      group_name: clean(group_name, 100, 'ONBOARDING_GROUP_INVALID', false) || null,
    };
  }

  let venue: NormalizedBootstrapOptions['venue'] = null;
  if (input.venue != null) {
    if (input.venue.data_es_id != null && !isDataEsId(input.venue.data_es_id)) throw new Error('DATA_ES_ID_INVALID');
    venue = {
      name: clean(input.venue.name, 255, 'ONBOARDING_VENUE_INVALID'),
      address: clean(input.venue.address, 500, 'ONBOARDING_VENUE_INVALID'),
      ...(input.venue.data_es_id != null ? { data_es_id: input.venue.data_es_id } : {}),
    };
  }

  return { lang, couleur: couleur.toLowerCase(), adresse, season, venue };
}

/** A September–August suggestion, never applied unless the user opts in. */
export function suggestedSeason(now = new Date()): BootstrapSeason {
  const startYear = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
  return { name: `${startYear}-${startYear + 1}`, start: `${startYear}-09-01`, end: `${startYear + 1}-08-31`, group_name: '' };
}
