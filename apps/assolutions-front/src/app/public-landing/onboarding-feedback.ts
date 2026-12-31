/** Field-level preflight for public onboarding. The shared normalizer and API remain authoritative. */
type Address = { Street: string; PostCode?: string; City: string; Country: string };
type Season = { name: string; start: string; end: string; group_name?: string };
type Venue = { name: string; address: string };
export type OnboardingDraft = {
  clubName: string; activity: string; clubEmail: string; adminEmail: string;
  sameEmail: boolean; phone: string; password: string; passwordConfirm: string; couleur: string;
  hasAddress: boolean; address: Address; seasonEnabled: boolean; season: Season;
  venueEnabled: boolean; venue: Venue;
};
export type FieldIssue = 'required' | 'length' | 'email' | 'password' | 'mismatch' | 'color' | 'postal' | 'date' | 'period' | 'rejected' | 'duplicate' | 'equipment';
export type FieldIssues = Record<string, FieldIssue>;
const emailOk = (value: string) => value.length <= 50 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return y >= 1000 && date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}
export function onboardingIssues(draft: OnboardingDraft): FieldIssues {
  const issues: FieldIssues = {};
  const check = (field: string, value: string | undefined, max: number, required = true) => {
    const clean = (value ?? '').trim();
    if (required && !clean) issues[field] = 'required';
    else if (clean.length > max) issues[field] = 'length';
  };
  check('name', draft.clubName, 100);
  check('activity', draft.activity, 100);
  if (!/^#[0-9a-f]{6}$/i.test(draft.couleur)) issues['color'] = 'color';
  if (!emailOk(draft.clubEmail.trim())) issues['clubEmail'] = 'email';
  check('phone', draft.phone, 30, false);
  if (draft.hasAddress) {
    check('street', draft.address.Street, 255);
    check('postal', draft.address.PostCode, 20, false);
    if (/^(fr|fra|france)$/i.test(draft.address.Country.trim()) && !/^\d{5}$/.test((draft.address.PostCode ?? '').trim())) issues['postal'] = 'postal';
    check('city', draft.address.City, 100);
    check('country', draft.address.Country, 100);
  }
  if (!draft.sameEmail && !emailOk(draft.adminEmail)) issues['adminEmail'] = 'email';
  if (draft.password.length < 8 || draft.password.length > 128 || !/\d/.test(draft.password)) issues['password'] = 'password';
  if (!draft.passwordConfirm) issues['confirm'] = 'required';
  else if (draft.password !== draft.passwordConfirm) issues['confirm'] = 'mismatch';
  if (draft.seasonEnabled) {
    check('seasonName', draft.season.name, 10);
    check('firstGroup', draft.season.group_name, 100, false);
    if (!validDate(draft.season.start)) issues['start'] = 'date';
    if (!validDate(draft.season.end)) issues['end'] = 'date';
    else if (!issues['start'] && draft.season.start > draft.season.end) issues['end'] = 'period';
  }
  if (draft.venueEnabled) {
    check('venueName', draft.venue.name, 255);
    check('venueAddress', draft.venue.address, 500);
  }
  return issues;
}
/** Only known form fields are surfaced; never print raw Nest validation or database errors. */
export function onboardingServerIssues(code: string, details: unknown, sameEmail: boolean): FieldIssues {
  const admin = sameEmail ? 'clubEmail' : 'adminEmail';
  const byCode: Record<string, [string, FieldIssue]> = {
    ACCOUNT_ALREADY_EXISTS: [admin, 'duplicate'], CLUB_NAME_REQUIRED: ['name', 'required'],
    ACTIVITY_REQUIRED: ['activity', 'required'], EMAIL_REQUIRED: [admin, 'email'],
    PASSWORD_TOO_WEAK: ['password', 'password'], ONBOARDING_COLOR_INVALID: ['color', 'color'],
    ONBOARDING_LANGUAGE_INVALID: ['lang', 'rejected'], ONBOARDING_ADDRESS_INVALID: ['street', 'rejected'],
    ONBOARDING_SEASON_INVALID: ['seasonName', 'rejected'], ONBOARDING_GROUP_INVALID: ['firstGroup', 'rejected'],
    ONBOARDING_VENUE_INVALID: ['venueName', 'rejected'], DATA_ES_ID_INVALID: ['venueName', 'equipment'],
    DATA_ES_NOT_FOUND: ['venueName', 'equipment'],
  };
  const entry = Object.prototype.hasOwnProperty.call(byCode, code) ? byCode[code] : undefined;
  if (entry) return { [entry[0]]: entry[1] };
  const messages = (details as { message?: unknown } | null)?.message;
  const fields: Record<string, string> = {
    club_name: 'name', activity: 'activity', email: admin, club_email: 'clubEmail', phone: 'phone', password: 'password',
    couleur: 'color', lang: 'lang', 'adresse.Street': 'street', 'adresse.PostCode': 'postal',
    'adresse.City': 'city', 'adresse.Country': 'country', 'season.name': 'seasonName', 'season.start': 'start',
    'season.end': 'end', 'season.group_name': 'firstGroup', 'venue.name': 'venueName',
    'venue.address': 'venueAddress', 'venue.data_es_id': 'venueName',
  };
  const issues: FieldIssues = {};
  if (Array.isArray(messages)) for (const msg of messages) {
    if (typeof msg !== 'string') continue;
    const key = msg.split(/\s/)[0];
    const field = Object.prototype.hasOwnProperty.call(fields, key) ? fields[key] : undefined;
    if (field) issues[field] = 'rejected';
  }
  return issues;
}
