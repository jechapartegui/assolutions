/** Calendar dates are local civil days, not UTC instants. */
export function dateInputValue(value: Date | string | null | undefined): string {
  if (!value) return '';
  if (typeof value === 'string') {
    const match = /^(\d{4}-\d{2}-\d{2})(?:T.*)?$/.exec(value);
    return match && parseDateInput(match[1]) ? match[1] : '';
  }
  if (Number.isNaN(value.getTime())) return '';
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}
export function parseDateInput(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  if (year < 1000 || year > 9999) return null;
  const date = new Date(year, month - 1, day, 12);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}


/** Normalize a stored birth date for a native date picker, including legacy French strings. */
export function birthDateInputValue(value: Date | string | null | undefined): string {
  if (typeof value === 'string') {
    const fr = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(value.trim());
    if (fr) return dateInputValue(`${fr[3]}-${fr[2].padStart(2, '0')}-${fr[1].padStart(2, '0')}`);
  }
  return dateInputValue(value);
}

/** A birth date is a civil day between 1900-01-01 and today, inclusive. */
export function parseBirthDate(value: string, today = new Date()): Date | null {
  const date = parseDateInput(value);
  if (!date || value < '1900-01-01' || value > dateInputValue(today)) return null;
  return date;
}
