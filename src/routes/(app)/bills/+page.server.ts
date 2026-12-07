import { isCalendarDate } from '#lib/dates.ts';
import { searchBills } from '#lib/server/domain/sales.ts';
import { contextFrom } from '#lib/server/request.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const text = event.url.searchParams.get('q') ?? '';
	const given = event.url.searchParams.get('date') ?? '';
	const date = isCalendarDate(given) ? given : '';
	return { text, date, bills: await searchBills(contextFrom(event), { text, date }) };
};
