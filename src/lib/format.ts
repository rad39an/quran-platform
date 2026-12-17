/** Arabic-Indic digits for display. Numbers in data stay Latin. */

const arabicDigits = new Intl.NumberFormat('ar-EG', { useGrouping: false });

export function toArabicDigits(value: number): string {
  return arabicDigits.format(value);
}

/** 3 → "٣"; keeps non-finite values out of the UI. */
export function formatCount(value: number): string {
  return Number.isFinite(value) ? toArabicDigits(Math.max(0, Math.trunc(value))) : '—';
}

const dateFormatter = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });

/** ISO timestamp → «٢٩ نوفمبر ٢٠٢٦»; invalid values yield an em dash. */
export function formatDateAr(iso: string): string {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? '—' : dateFormatter.format(time);
}
