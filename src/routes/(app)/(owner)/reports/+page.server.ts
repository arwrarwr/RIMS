import { salesReport, stockValue } from '#lib/server/domain/reports.ts';
import { rangeFrom } from '#lib/server/filters.ts';
import { contextFrom } from '#lib/server/request.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const ctx = contextFrom(event);
	const by = event.url.searchParams.get('by') === 'month' ? 'month' : 'day';
	const range = rangeFrom(ctx, event.url, 30);
	return { by, report: await salesReport(ctx, range, by), stock: await stockValue(ctx) } as const;
};
