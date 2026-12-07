import { isCalendarDate } from '#lib/dates.ts';
import { billErrorChart, listProblemBills } from '#lib/server/domain/bill-errors.ts';
import { rangeFrom } from '#lib/server/filters.ts';
import { contextFrom } from '#lib/server/request.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const ctx = contextFrom(event);
	const range = rangeFrom(ctx, event.url, 90);
	const day = event.url.searchParams.get('day') ?? '';
	return {
		range,
		chart: await billErrorChart(ctx, range),
		/** The day whose bills are shown. */
		selected: isCalendarDate(day)
			? { date: day, bills: await listProblemBills(ctx, { from: day, to: day }) }
			: null
	};
};
