import { addDays, daysBetween, isCalendarDate } from '#lib/dates.ts';
import { type Context, today } from './context.ts';

/** Calendar dates, both included. */
export interface DateRange {
	from: string;
	to: string;
}

/** Dates chosen by the user. Missing or invalid ones give the last `days` days. */
export function chooseRange(
	ctx: Context,
	from: string | null,
	to: string | null,
	days: number
): DateRange {
	const end = to && isCalendarDate(to) ? to : today(ctx);
	const start = from && isCalendarDate(from) ? from : addDays(end, 1 - days);
	return start <= end ? { from: start, to: end } : { from: end, to: start };
}

export const daysIn = (range: DateRange) => daysBetween(range.from, range.to) + 1;

export const inRange = (date: string, range: DateRange) => date >= range.from && date <= range.to;

/** The moment a calendar date starts in India. */
export const startOfDay = (date: string) => new Date(`${date}T00:00:00+05:30`);
