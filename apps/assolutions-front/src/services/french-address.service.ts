/** Public BAN address lookup via the IGN Géoplateforme (no account data or API token). */
export interface FrenchAddressSuggestion {
  label: string;
  street: string;
  postCode: string;
  city: string;
}

export function isFrenchProjectLanguage(lang: string | null | undefined): boolean {
  return /^fr(?:[-_]fr)?$/i.test((lang ?? '').trim());
}

export async function searchFrenchAddresses(
  query: string,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<FrenchAddressSuggestion[]> {
  const clean = query.trim();
  if (clean.length < 4) return [];

  const url = new URL('https://data.geopf.fr/geocodage/search');
  url.search = new URLSearchParams({ q: clean, index: 'address', limit: '7', autocomplete: '1' }).toString();
  const response = await request(url.toString(), {
    signal,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('French address lookup unavailable');

  const result: unknown = await response.json();
  if (!result || typeof result !== 'object' || !('features' in result) || !Array.isArray(result.features)) {
    throw new Error('Invalid French address lookup response');
  }
  const suggestions: FrenchAddressSuggestion[] = [];
  const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';

  for (const feature of result.features) {
    const properties = feature?.properties;
    if (!properties || !['housenumber', 'street'].includes(properties.type)) continue;
    const label = text(properties.label);
    const street = text(properties.name) ||
      [text(properties.housenumber), text(properties.street)].filter(Boolean).join(' ');
    const postCode = text(properties.postcode);
    const city = text(properties.city);
    if (!label || !street || !/^\d{5}$/.test(postCode) || !city) continue;
    if (suggestions.some(item => item.street === street && item.postCode === postCode && item.city === city)) continue;
    suggestions.push({ label, street, postCode, city });
  }
  return suggestions;
}
