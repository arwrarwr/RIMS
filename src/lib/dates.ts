/** Calendar dates are 'YYYY-MM-DD' strings in Indian time. */

const IST = 'Asia/Kolkata';
const isoDate = new Intl.DateTimeFormat('en-CA', {
	timeZone: IST,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
});

export function dateInIndia(instant: Date): string {
	return isoDate.format(instant);
}

export function addDays(date: string, days: number): string {
	const d = new Date(`${date}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
	return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
}

export function isCalendarDate(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const d = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** An expiry date is the last day goods may be sold. Null never expires. */
export const hasExpired = (expiryDate: string | null, today: string) =>
	expiryDate !== null && expiryDate < today;

/** Indian financial year (April to March), e.g. '26-27'. */
export function financialYear(date: string): string {
	const year = Number(date.slice(0, 4));
	const start = Number(date.slice(5, 7)) >= 4 ? year : year - 1;
	return `${String(start % 100).padStart(2, '0')}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export function formatDate(date: string): string {
	return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', {
		timeZone: 'UTC',
		day: 'numeric',
		month: 'short',
		year: 'numeric'
	});
}

export function formatDateTime(instant: Date): string {
	return instant.toLocaleString('en-IN', {
		timeZone: IST,
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		hour: 'numeric',
		minute: '2-digit'
	});
}
